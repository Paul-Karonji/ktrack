'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Building2,
  Layers,
  User,
  Clock,
  ArrowRight,
  RefreshCw,
  Search,
  Filter,
  Check,
  Eye,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { AdminGuard } from '@/components/admin-guard';
import {
  ConflictInspectorModal,
  ConflictRecord,
} from '@/components/conflict-inspector-modal';

function ConflictsPageContent() {
  const [conflicts, setConflicts] = useState<ConflictRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filter & Search
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'RESOLVED'>('ACTIVE');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Inspector Modal
  const [activeConflict, setActiveConflict] = useState<ConflictRecord | null>(null);
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(false);

  const loadConflicts = useCallback(async (showLoader = true) => {
    if (showLoader) setIsLoading(true);
    else setIsRefreshing(true);
    setErrorMessage(null);

    try {
      const data = await apiClient.get<ConflictRecord[]>('/api/admin/conflicts');
      setConflicts(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to load conflict records.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadConflicts();
  }, [loadConflicts]);

  // Determine if a conflict is still active or resolved
  const isConflictActive = (c: ConflictRecord) => {
    return c.observation1.status === 'CONFLICT' || c.observation2.status === 'CONFLICT';
  };

  // Metrics
  const metrics = useMemo(() => {
    const total = conflicts.length;
    const active = conflicts.filter((c) => isConflictActive(c)).length;
    const resolved = total - active;

    const affectedStations = new Set<string>();
    for (const c of conflicts) {
      if (c.observation1.pollingStationId) affectedStations.add(c.observation1.pollingStationId);
      if (c.observation2.pollingStationId) affectedStations.add(c.observation2.pollingStationId);
    }

    return {
      total,
      active,
      resolved,
      stationsCount: affectedStations.size,
    };
  }, [conflicts]);

  // Filtered conflicts list
  const filteredConflicts = useMemo(() => {
    return conflicts.filter((c) => {
      const active = isConflictActive(c);
      if (statusFilter === 'ACTIVE' && !active) return false;
      if (statusFilter === 'RESOLVED' && active) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const cand1 = c.observation1.candidateName?.toLowerCase() || '';
        const cand2 = c.observation2.candidateName?.toLowerCase() || '';
        const st1 = c.observation1.stationName?.toLowerCase() || '';
        const st2 = c.observation2.stationName?.toLowerCase() || '';
        const pos = c.observation1.position?.toLowerCase() || '';
        return (
          cand1.includes(q) ||
          cand2.includes(q) ||
          st1.includes(q) ||
          st2.includes(q) ||
          pos.includes(q)
        );
      }

      return true;
    });
  }, [conflicts, statusFilter, searchQuery]);

  const handleOpenInspector = (c: ConflictRecord) => {
    setActiveConflict(c);
    setIsInspectorOpen(true);
  };

  const handleConflictResolved = () => {
    loadConflicts(false);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 bg-white min-h-[calc(100vh-140px)]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-red-600 text-xs font-semibold uppercase tracking-wider mb-1">
            <AlertTriangle className="w-4 h-4" />
            <span>Conflict Resolution Console</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Observation Discrepancies
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Reconcile multi-observer vote count disparities with side-by-side Cloudflare R2 tally sheet evidence.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => loadConflicts(false)}
            disabled={isRefreshing || isLoading}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 rounded-md border border-slate-200 transition-colors shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-blue-600' : ''}`} />
            <span>Refresh Conflicts</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="flex items-start gap-2.5 p-4 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm font-medium">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-600" />
          <div className="flex-1">{errorMessage}</div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold block">
            Total Conflicts Detected
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1 block">
            {metrics.total.toLocaleString()}
          </span>
          <span className="text-[10px] text-slate-400 mt-1 block font-mono">
            {metrics.stationsCount} stations affected
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-red-700 font-semibold block">
            Active / Unresolved
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-1 block">
            {metrics.active.toLocaleString()}
          </span>
          <span className="text-[10px] text-red-700 mt-1 block font-mono">
            Requires admin determination
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-emerald-700 font-semibold block">
            Resolved
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-emerald-600 mt-1 block">
            {metrics.resolved.toLocaleString()}
          </span>
          <span className="text-[10px] text-emerald-700 mt-1 block font-mono">
            Status overridden with audit comment
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-slate-600 font-semibold block">
            Resolution Rate
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1 block">
            {metrics.total > 0 ? Math.round((metrics.resolved / metrics.total) * 100) : 100}%
          </span>
          <span className="text-[10px] text-slate-400 mt-1 block font-mono">
            Live audit status
          </span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
        {/* Status Pills */}
        <div className="flex items-center gap-1.5" aria-label="Filter Conflicts">
          <button
            type="button"
            onClick={() => setStatusFilter('ACTIVE')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md min-h-[36px] transition-colors ${
              statusFilter === 'ACTIVE'
                ? 'bg-red-600 text-white shadow-xs'
                : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            Active Discrepancies ({metrics.active})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('RESOLVED')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md min-h-[36px] transition-colors ${
              statusFilter === 'RESOLVED'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            Resolved ({metrics.resolved})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md min-h-[36px] transition-colors ${
              statusFilter === 'ALL'
                ? 'bg-slate-800 text-white shadow-xs'
                : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            All ({metrics.total})
          </button>
        </div>

        {/* Search */}
        <div className="relative sm:w-72">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by candidate or station..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 placeholder:text-slate-400 text-slate-900"
          />
        </div>
      </div>

      {/* Conflict Records List */}
      {isLoading ? (
        <div className="py-20 flex flex-col items-center justify-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <p className="text-xs text-slate-500 font-medium">Checking for observation conflicts...</p>
        </div>
      ) : filteredConflicts.length === 0 ? (
        <div className="p-12 text-center bg-slate-50 rounded-xl border border-slate-200 space-y-3">
          <div className="p-3 bg-white rounded-full border border-slate-200 w-12 h-12 mx-auto flex items-center justify-center text-emerald-600">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            {statusFilter === 'ACTIVE'
              ? 'Zero Active Conflicts'
              : 'No Conflict Records Match Your Query'}
          </h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {statusFilter === 'ACTIVE'
              ? 'All field observation reports from concurrent observers are currently aligned and verified.'
              : 'Try changing your search term or switching to another filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              Displaying <span className="font-bold text-slate-900 font-mono tabular-nums">{filteredConflicts.length}</span>{' '}
              conflict record(s)
            </span>
            <span className="font-mono text-[11px]">Audit Protocol: SHA-256</span>
          </div>

          <div className="space-y-4">
            {filteredConflicts.map((c) => {
              const active = isConflictActive(c);
              const delta = Math.abs(c.observation1.votes - c.observation2.votes);
              const stName =
                c.observation1.stationName ||
                c.observation1.pollingStation?.name ||
                c.observation2.stationName ||
                'Polling Station';
              const location = [
                c.observation1.pollingStation?.county,
                c.observation1.pollingStation?.ward,
              ]
                .filter(Boolean)
                .join(', ');

              return (
                <div
                  key={c.id}
                  className={`bg-white rounded-xl border shadow-xs overflow-hidden transition-all ${
                    active ? 'border-red-200 ring-1 ring-red-100' : 'border-slate-200 opacity-90'
                  }`}
                >
                  {/* Card Header Bar */}
                  <div
                    className={`px-5 py-3 border-b flex flex-wrap items-center justify-between gap-3 ${
                      active ? 'bg-red-50/50 border-red-100' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-bold text-[10px] uppercase px-2 py-0.5 rounded border ${
                          active
                            ? 'bg-red-100 text-red-800 border-red-300'
                            : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        }`}
                      >
                        {active ? (
                          <>
                            <AlertTriangle className="w-3 h-3 text-red-600" />
                            <span>Active Conflict</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Resolved</span>
                          </>
                        )}
                      </span>

                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        ID: {c.id.slice(0, 16)}...
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-red-700 bg-red-100/70 px-2.5 py-0.5 rounded-full font-mono tabular-nums">
                        Discrepancy Delta: {delta.toLocaleString()} votes
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        {new Date(c.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                  </div>

                  {/* Card Content Grid */}
                  <div className="p-5 space-y-4">
                    {/* Station & Candidate Info */}
                    <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs text-slate-600">
                          <Building2 className="w-3.5 h-3.5 text-slate-400" />
                          <span className="font-bold text-slate-900">{stName}</span>
                          {location && <span className="text-slate-500">({location})</span>}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs font-semibold text-slate-500">
                            Position:
                          </span>
                          <span className="text-xs font-mono font-semibold uppercase text-slate-700">
                            {c.observation1.position}
                          </span>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold block">
                          Contested Candidate
                        </span>
                        <span className="text-base font-bold text-slate-900 block">
                          {c.observation1.candidateName}
                        </span>
                      </div>
                    </div>

                    {/* Discrepancy Side-by-Side Strip */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Observer 1 */}
                      <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-mono text-[11px] font-bold flex items-center justify-center">
                              A
                            </span>
                            <span className="text-xs font-mono font-semibold text-slate-700">
                              {c.observation1.observerUsername || 'Observer A'}
                            </span>
                          </div>
                          <span
                            className={`text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded border ${
                              c.observation1.status === 'VALID'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : c.observation1.status === 'CONFLICT'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {c.observation1.status}
                          </span>
                        </div>

                        <div className="flex items-baseline justify-between pt-1">
                          <span className="text-xs text-slate-500">Reported Count:</span>
                          <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                            {c.observation1.votes.toLocaleString()}
                          </span>
                        </div>
                      </div>

                      {/* Observer 2 */}
                      <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span className="w-5 h-5 rounded-full bg-slate-700 text-white font-mono text-[11px] font-bold flex items-center justify-center">
                              B
                            </span>
                            <span className="text-xs font-mono font-semibold text-slate-700">
                              {c.observation2.observerUsername || 'Observer B'}
                            </span>
                          </div>
                          <span
                            className={`text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded border ${
                              c.observation2.status === 'VALID'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : c.observation2.status === 'CONFLICT'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {c.observation2.status}
                          </span>
                        </div>

                        <div className="flex items-baseline justify-between pt-1">
                          <span className="text-xs text-slate-500">Reported Count:</span>
                          <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                            {c.observation2.votes.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Conflict Explanation & Triggers */}
                    <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <p className="text-xs text-slate-500 italic">
                        {c.reason}
                      </p>

                      <button
                        type="button"
                        onClick={() => handleOpenInspector(c)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-md min-h-[44px] transition-colors shadow-xs"
                      >
                        <Eye className="w-4 h-4" />
                        <span>Inspect & Resolve</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Side-by-Side Conflict Inspector Modal */}
      {isInspectorOpen && activeConflict && (
        <ConflictInspectorModal
          conflict={activeConflict}
          isOpen={isInspectorOpen}
          onClose={() => {
            setIsInspectorOpen(false);
            setActiveConflict(null);
          }}
          onResolved={handleConflictResolved}
        />
      )}
    </div>
  );
}

export default function AdminConflictsPage() {
  return (
    <AdminGuard>
      <ConflictsPageContent />
    </AdminGuard>
  );
}

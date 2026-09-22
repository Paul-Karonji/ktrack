'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  LayoutDashboard,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  XCircle,
  Clock,
  Building2,
  User,
  Hash,
  ExternalLink,
  ShieldCheck,
  Loader2,
  RefreshCw,
  Layers,
  Check,
  Copy,
  SlidersHorizontal,
  ChevronRight,
  ImageIcon,
  X,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { useTallyStream } from '@/lib/use-tally-stream';
import { AdminGuard } from '@/components/admin-guard';
import { FlagObservationModal, ObservationDetail } from '@/components/flag-observation-modal';

interface ObservationRecord {
  id: string;
  submissionGroupId: string;
  observerId: string;
  pollingStationId: string;
  position: string;
  candidateName: string;
  votes: number;
  photoUrl: string;
  status: string;
  createdAt: string | Date;
  timestamp?: string | Date;
  hash: string;
  station?: {
    id: string;
    name: string;
    county?: string | null;
    ward?: string | null;
    registeredVoters?: number | null;
  } | null;
  pollingStation?: {
    id: string;
    name: string;
    county?: string | null;
    ward?: string | null;
    registeredVoters?: number | null;
  } | null;
  observerUsername?: string | null;
}

interface VerificationState {
  isVerifying: boolean;
  verified?: boolean;
  message?: string;
}

function AdminDashboardContent() {
  const [observations, setObservations] = useState<ObservationRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filters
  const [stationQuery, setStationQuery] = useState<string>('');
  const [candidateQuery, setCandidateQuery] = useState<string>('');
  const [selectedPosition, setSelectedPosition] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');

  // Modals & Verifications
  const [selectedObservation, setSelectedObservation] = useState<ObservationDetail | null>(null);
  const [isFlagModalOpen, setIsFlagModalOpen] = useState<boolean>(false);
  const [verificationMap, setVerificationMap] = useState<Record<string, VerificationState>>({});
  const [copiedHashId, setCopiedHashId] = useState<string | null>(null);

  // Photo modal preview
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  // Live SSE stream connection
  const { isConnected: isSseConnected } = useTallyStream({
    onUpdate: () => {
      // Background re-fetch observations when stream notifies an update
      loadObservations(false);
    },
  });

  const loadObservations = useCallback(async (showLoader = true) => {
    if (showLoader) setIsLoading(true);
    else setIsRefreshing(true);
    setErrorMessage(null);

    try {
      const data = await apiClient.get<ObservationRecord[]>('/api/admin/observations');
      setObservations(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to fetch field observations.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadObservations();
  }, [loadObservations]);

  // Copy hash helper
  const handleCopyHash = (hash: string, id: string) => {
    navigator.clipboard.writeText(hash);
    setCopiedHashId(id);
    setTimeout(() => setCopiedHashId(null), 2000);
  };

  // Live cryptographic verification against backend
  const handleVerifyHash = async (obsId: string) => {
    setVerificationMap((prev) => ({
      ...prev,
      [obsId]: { isVerifying: true },
    }));

    try {
      const res = await apiClient.post<{
        observationId: string;
        verified: boolean;
        storedHash: string;
        calculatedHash: string;
      }>('/api/system/verify-hash', {
        observationId: obsId,
      });

      setVerificationMap((prev) => ({
        ...prev,
        [obsId]: {
          isVerifying: false,
          verified: res.verified,
          message: res.verified ? 'Cryptographic match: Untampered' : 'Hash mismatch detected!',
        },
      }));
    } catch (err: any) {
      setVerificationMap((prev) => ({
        ...prev,
        [obsId]: {
          isVerifying: false,
          verified: false,
          message: err?.message || 'Verification check failed',
        },
      }));
    }
  };

  // Distinct Positions for filter dropdown
  const distinctPositions = useMemo(() => {
    const posSet = new Set<string>();
    for (const obs of observations) {
      if (obs.position) posSet.add(obs.position);
    }
    return Array.from(posSet).sort();
  }, [observations]);

  // Filtered observations
  const filteredObservations = useMemo(() => {
    return observations.filter((obs) => {
      // Status filter
      if (selectedStatus !== 'ALL' && obs.status !== selectedStatus) {
        return false;
      }

      // Position filter
      if (selectedPosition !== 'ALL' && obs.position !== selectedPosition) {
        return false;
      }

      // Station query
      if (stationQuery.trim()) {
        const q = stationQuery.trim().toLowerCase();
        const sName = obs.station?.name?.toLowerCase() || obs.pollingStation?.name?.toLowerCase() || '';
        const sId = obs.pollingStationId?.toLowerCase() || '';
        const county = obs.station?.county?.toLowerCase() || obs.pollingStation?.county?.toLowerCase() || '';
        const ward = obs.station?.ward?.toLowerCase() || obs.pollingStation?.ward?.toLowerCase() || '';
        if (!sName.includes(q) && !sId.includes(q) && !county.includes(q) && !ward.includes(q)) {
          return false;
        }
      }

      // Candidate query
      if (candidateQuery.trim()) {
        const q = candidateQuery.trim().toLowerCase();
        const cName = obs.candidateName?.toLowerCase() || '';
        if (!cName.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [observations, selectedStatus, selectedPosition, stationQuery, candidateQuery]);

  // Overall KPI Metrics
  const metrics = useMemo(() => {
    const total = observations.length;
    const valid = observations.filter((o) => o.status === 'VALID').length;
    const conflict = observations.filter((o) => o.status === 'CONFLICT').length;
    const suspicious = observations.filter((o) => o.status === 'SUSPICIOUS').length;
    const invalid = observations.filter((o) => o.status === 'INVALID').length;

    const stationSet = new Set<string>();
    for (const obs of observations) {
      if (obs.pollingStationId) stationSet.add(obs.pollingStationId);
    }

    return {
      total,
      valid,
      conflict,
      suspicious,
      invalid,
      reportingStations: stationSet.size,
    };
  }, [observations]);

  const handleOpenFlagModal = (obs: ObservationRecord) => {
    setSelectedObservation({
      id: obs.id,
      pollingStationId: obs.pollingStationId,
      position: obs.position,
      candidateName: obs.candidateName,
      votes: obs.votes,
      photoUrl: obs.photoUrl,
      status: obs.status,
      createdAt: obs.createdAt,
      hash: obs.hash,
      station: obs.station || obs.pollingStation,
      stationName: obs.station?.name || obs.pollingStation?.name,
      observerUsername: obs.observerUsername,
    });
    setIsFlagModalOpen(true);
  };

  const handleStatusUpdateSuccess = (updated: any) => {
    setObservations((prev) =>
      prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
    );
  };

  const resetFilters = () => {
    setStationQuery('');
    setCandidateQuery('');
    setSelectedPosition('ALL');
    setSelectedStatus('ALL');
  };

  const hasActiveFilters =
    stationQuery !== '' || candidateQuery !== '' || selectedPosition !== 'ALL' || selectedStatus !== 'ALL';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 bg-white min-h-[calc(100vh-140px)]">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-blue-600 text-xs font-semibold uppercase tracking-wider mb-1">
            <LayoutDashboard className="w-4 h-4" />
            <span>Command Center</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Field Observation Grid
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Real-time feed of submitted observer tallies, cryptographic hashes, and verification flags.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-2.5 py-1.5 bg-slate-50 rounded-md border border-slate-200 text-xs font-mono">
            <span
              className={`w-2 h-2 rounded-full ${
                isSseConnected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
              }`}
            />
            <span className="text-slate-600">
              {isSseConnected ? 'Live Stream Active' : 'Connecting Stream...'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => loadObservations(false)}
            disabled={isRefreshing || isLoading}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 rounded-md border border-slate-200 transition-colors shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-blue-600' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="flex items-start gap-2.5 p-4 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm font-medium">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-600" />
          <div className="flex-1">{errorMessage}</div>
        </div>
      )}

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold block">
            Total Observations
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1 block">
            {metrics.total.toLocaleString()}
          </span>
          <span className="text-[10px] text-slate-400 mt-1 block font-mono">
            Across {metrics.reportingStations} polling stations
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-emerald-700 font-semibold block">
            Valid (Counted)
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-emerald-600 mt-1 block">
            {metrics.valid.toLocaleString()}
          </span>
          <span className="text-[10px] text-emerald-700 mt-1 block font-mono">
            {metrics.total > 0 ? Math.round((metrics.valid / metrics.total) * 100) : 0}% of total
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-red-700 font-semibold block">
            Conflicts Detected
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-1 block">
            {metrics.conflict.toLocaleString()}
          </span>
          <span className="text-[10px] text-red-700 mt-1 block">
            <Link href="/admin/conflicts" className="underline font-semibold">
              Resolve in Console
            </Link>
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-amber-700 font-semibold block">
            Suspicious
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1 block">
            {metrics.suspicious.toLocaleString()}
          </span>
          <span className="text-[10px] text-amber-700 mt-1 block font-mono">
            Excluded from tally
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-slate-600 font-semibold block">
            Invalid / Rejected
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-slate-700 mt-1 block">
            {metrics.invalid.toLocaleString()}
          </span>
          <span className="text-[10px] text-slate-400 mt-1 block font-mono">
            Zero tally contribution
          </span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
            <SlidersHorizontal className="w-4 h-4 text-slate-500" />
            <span>Filter Observations</span>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 underline"
            >
              Reset Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Station Filter */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              <Building2 className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={stationQuery}
              onChange={(e) => setStationQuery(e.target.value)}
              placeholder="Search station or county..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 placeholder:text-slate-400 text-slate-900"
            />
          </div>

          {/* Candidate Filter */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={candidateQuery}
              onChange={(e) => setCandidateQuery(e.target.value)}
              placeholder="Search candidate..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 placeholder:text-slate-400 text-slate-900"
            />
          </div>

          {/* Position Selector */}
          <div>
            <select
              value={selectedPosition}
              onChange={(e) => setSelectedPosition(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-900"
            >
              <option value="ALL">All Positions</option>
              {distinctPositions.map((pos) => (
                <option key={pos} value={pos}>
                  {pos}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-900"
            >
              <option value="ALL">All Statuses</option>
              <option value="VALID">VALID (Counted)</option>
              <option value="CONFLICT">CONFLICT (Disputed)</option>
              <option value="SUSPICIOUS">SUSPICIOUS (Audit Required)</option>
              <option value="INVALID">INVALID (Rejected)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Observation Data Grid */}
      {isLoading ? (
        <div className="py-20 flex flex-col items-center justify-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <p className="text-xs text-slate-500 font-medium">Loading field observations from database...</p>
        </div>
      ) : filteredObservations.length === 0 ? (
        <div className="p-12 text-center bg-slate-50 rounded-xl border border-slate-200 space-y-3">
          <div className="p-3 bg-white rounded-full border border-slate-200 w-12 h-12 mx-auto flex items-center justify-center text-slate-400">
            <Search className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">No Observations Found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {hasActiveFilters
              ? 'No observations match your selected filters. Try clearing filters to see all submissions.'
              : 'No field observations have been recorded yet in this election.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-3 py-1.5 text-xs font-semibold text-blue-600 bg-white border border-blue-200 rounded-md hover:bg-blue-50 transition-colors"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              Showing <span className="font-bold text-slate-800 font-mono tabular-nums">{filteredObservations.length}</span>{' '}
              observations
            </span>
            <span className="font-mono text-[11px]">Strict Immutability Enforced</span>
          </div>

          {/* Desktop Table View */}
          <div className="hidden lg:block bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Station & Ward</th>
                    <th className="py-3.5 px-4">Position / Candidate</th>
                    <th className="py-3.5 px-4 text-right">Votes</th>
                    <th className="py-3.5 px-4">Observer</th>
                    <th className="py-3.5 px-4">Tally Photo</th>
                    <th className="py-3.5 px-4">SHA-256 Hash</th>
                    <th className="py-3.5 px-4">Submitted</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredObservations.map((obs) => {
                    const stName = obs.station?.name || obs.pollingStation?.name || 'Station';
                    const stLocation = [
                      obs.station?.county || obs.pollingStation?.county,
                      obs.station?.ward || obs.pollingStation?.ward,
                    ]
                      .filter(Boolean)
                      .join(', ');

                    const verification = verificationMap[obs.id];

                    return (
                      <tr key={obs.id} className="hover:bg-slate-50/70 transition-colors">
                        {/* Status */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 font-mono font-bold text-[10px] uppercase px-2 py-0.5 rounded border ${
                              obs.status === 'VALID'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : obs.status === 'CONFLICT'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : obs.status === 'SUSPICIOUS'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {obs.status === 'VALID' && <CheckCircle2 className="w-3 h-3" />}
                            {obs.status === 'CONFLICT' && <AlertTriangle className="w-3 h-3" />}
                            {obs.status === 'SUSPICIOUS' && <AlertCircle className="w-3 h-3" />}
                            {obs.status === 'INVALID' && <XCircle className="w-3 h-3" />}
                            <span>{obs.status}</span>
                          </span>
                        </td>

                        {/* Station */}
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 truncate max-w-[180px]">
                            {stName}
                          </div>
                          {stLocation && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                              {stLocation}
                            </div>
                          )}
                        </td>

                        {/* Position / Candidate */}
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900 truncate max-w-[160px]">
                            {obs.candidateName}
                          </div>
                          <div className="text-[10px] font-mono uppercase text-slate-500">
                            {obs.position}
                          </div>
                        </td>

                        {/* Votes */}
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-sm font-bold text-slate-900">
                          {obs.votes.toLocaleString()}
                        </td>

                        {/* Observer */}
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-600 truncate max-w-[120px]">
                          {obs.observerUsername || 'Anonymous'}
                        </td>

                        {/* Photo */}
                        <td className="py-3 px-4">
                          {obs.photoUrl ? (
                            <button
                              type="button"
                              onClick={() => setPreviewPhotoUrl(obs.photoUrl)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-800 underline"
                              title="View Cloudflare R2 Tally Photo"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              <span>Photo</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">None</span>
                          )}
                        </td>

                        {/* Hash */}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1 font-mono text-[11px] text-slate-600">
                            <span className="truncate max-w-[100px]">{obs.hash}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyHash(obs.hash, obs.id)}
                              className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors"
                              title="Copy SHA-256 hash"
                            >
                              {copiedHashId === obs.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>

                        {/* Submitted Timestamp */}
                        <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums text-[11px] text-slate-500">
                          {new Date(obs.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </td>

                        {/* Actions */}
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Live Hash Verify Trigger */}
                            <button
                              type="button"
                              onClick={() => handleVerifyHash(obs.id)}
                              disabled={verification?.isVerifying}
                              className={`p-1.5 rounded-md border text-[11px] transition-colors ${
                                verification?.verified === true
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                  : verification?.verified === false
                                  ? 'bg-red-50 text-red-700 border-red-300'
                                  : 'bg-white text-slate-600 hover:text-slate-900 border-slate-200 hover:bg-slate-50'
                              }`}
                              title={
                                verification?.message || 'Verify cryptographic SHA-256 hash integrity'
                              }
                            >
                              {verification?.isVerifying ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                              ) : verification?.verified === true ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              ) : verification?.verified === false ? (
                                <AlertCircle className="w-3.5 h-3.5 text-red-600" />
                              ) : (
                                <ShieldCheck className="w-3.5 h-3.5" />
                              )}
                            </button>

                            {/* Flag / Review Status Modal Trigger */}
                            <button
                              type="button"
                              onClick={() => handleOpenFlagModal(obs)}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-md transition-colors shadow-xs"
                            >
                              Review
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Stacked Card View */}
          <div className="lg:hidden space-y-3">
            {filteredObservations.map((obs) => {
              const stName = obs.station?.name || obs.pollingStation?.name || 'Station';
              const stLocation = [
                obs.station?.county || obs.pollingStation?.county,
                obs.station?.ward || obs.pollingStation?.ward,
              ]
                .filter(Boolean)
                .join(', ');

              const verification = verificationMap[obs.id];

              return (
                <div
                  key={obs.id}
                  className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-900 text-sm block">{stName}</span>
                      {stLocation && <span className="text-xs text-slate-500 block">{stLocation}</span>}
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 font-mono font-bold text-[10px] uppercase px-2 py-0.5 rounded border ${
                        obs.status === 'VALID'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : obs.status === 'CONFLICT'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : obs.status === 'SUSPICIOUS'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {obs.status}
                    </span>
                  </div>

                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold block">
                        {obs.position}
                      </span>
                      <span className="text-sm font-bold text-slate-900 block">{obs.candidateName}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold block">
                        Votes
                      </span>
                      <span className="text-lg font-bold font-mono tabular-nums text-slate-900 block">
                        {obs.votes.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                    <span>Observer: {obs.observerUsername || 'Anonymous'}</span>
                    <span>{new Date(obs.createdAt).toLocaleTimeString()}</span>
                  </div>

                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {obs.photoUrl && (
                        <button
                          type="button"
                          onClick={() => setPreviewPhotoUrl(obs.photoUrl)}
                          className="flex items-center gap-1 text-xs font-semibold text-blue-600 underline"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>Photo</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleVerifyHash(obs.id)}
                        className="flex items-center gap-1 text-xs font-mono text-slate-600 hover:text-slate-900"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{verification?.verified ? 'Verified' : 'Verify'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenFlagModal(obs)}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md min-h-[44px] transition-colors"
                    >
                      Review / Flag
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Status Flag Modal */}
      {isFlagModalOpen && selectedObservation && (
        <FlagObservationModal
          observation={selectedObservation}
          isOpen={isFlagModalOpen}
          onClose={() => {
            setIsFlagModalOpen(false);
            setSelectedObservation(null);
          }}
          onSuccess={handleStatusUpdateSuccess}
        />
      )}

      {/* Cloudflare R2 Photo Modal Preview */}
      {previewPhotoUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="relative max-w-3xl w-full bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Tally Sheet Form Photo Evidence
              </span>
              <button
                type="button"
                onClick={() => setPreviewPhotoUrl(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                aria-label="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto flex items-center justify-center bg-slate-100 rounded-lg p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewPhotoUrl}
                alt="Cloudflare R2 Tally Sheet Form"
                className="max-h-[70vh] object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <AdminGuard>
      <AdminDashboardContent />
    </AdminGuard>
  );
}

'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  FileText,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  Loader2,
  Plus,
  Clock,
  Calendar,
  Layers,
  MapPin,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { apiClient } from '@/lib/api-client';
import { Observation, ObservationStatus } from '@votewatch/shared';

interface HashVerificationState {
  isVerifying: boolean;
  verified?: boolean;
  message?: string;
}

export default function MySubmissionsPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();

  const [observations, setObservations] = useState<Observation[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filters & Search
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Hash verification states by observation ID
  const [verificationMap, setVerificationMap] = useState<Record<string, HashVerificationState>>({});
  const [copiedHashId, setCopiedHashId] = useState<string | null>(null);

  // Re-route if unauthenticated
  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      router.push('/login?redirect=/my-submissions');
    }
  }, [isAuthenticated, isAuthLoading, router]);

  // Fetch observations
  const loadSubmissions = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoading(true);
    try {
      const res = await apiClient.get<Observation[]>('/api/observations/self');
      setObservations(Array.isArray(res) ? res : []);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to load submission history.');
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      loadSubmissions();
    }
  }, [isAuthenticated, loadSubmissions]);

  // Copy hash helper
  const handleCopyHash = (hash: string, id: string) => {
    navigator.clipboard.writeText(hash);
    setCopiedHashId(id);
    setTimeout(() => setCopiedHashId(null), 2000);
  };

  // Verify SHA-256 hash live against backend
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
          message: err?.message || 'Verification failed',
        },
      }));
    }
  };

  // Summary Metrics
  const metrics = useMemo(() => {
    const total = observations.length;
    const valid = observations.filter((o) => o.status === ObservationStatus.VALID).length;
    const conflict = observations.filter((o) => o.status === ObservationStatus.CONFLICT).length;
    const suspicious = observations.filter((o) => o.status === ObservationStatus.SUSPICIOUS).length;
    const invalid = observations.filter((o) => o.status === ObservationStatus.INVALID).length;
    return { total, valid, conflict, suspicious, invalid };
  }, [observations]);

  // Filtered observations
  const filteredObservations = useMemo(() => {
    return observations.filter((obs) => {
      // Status filter
      if (statusFilter !== 'ALL' && obs.status !== statusFilter) {
        return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const candName = obs.candidateName?.toLowerCase() || '';
        const position = obs.position?.toLowerCase() || '';
        const stationId = obs.pollingStationId?.toLowerCase() || '';
        const hash = obs.hash?.toLowerCase() || '';
        return (
          candName.includes(q) ||
          position.includes(q) ||
          stationId.includes(q) ||
          hash.includes(q)
        );
      }

      return true;
    });
  }, [observations, statusFilter, searchQuery]);

  // Group by submissionGroupId for structured viewing
  const groupedSubmissions = useMemo(() => {
    const groups: Record<
      string,
      {
        submissionGroupId: string;
        pollingStationId: string;
        position: string;
        photoUrl: string;
        createdAt: string | Date;
        observations: Observation[];
      }
    > = {};

    for (const obs of filteredObservations) {
      const gId = obs.submissionGroupId || obs.id;
      if (!groups[gId]) {
        groups[gId] = {
          submissionGroupId: gId,
          pollingStationId: obs.pollingStationId,
          position: obs.position,
          photoUrl: obs.photoUrl,
          createdAt: obs.createdAt,
          observations: [],
        };
      }
      groups[gId].observations.push(obs);
    }

    return Object.values(groups);
  }, [filteredObservations]);

  if (isAuthLoading || (isLoading && observations.length === 0)) {
    return (
      <div className="min-h-[calc(100vh-140px)] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-blue-600 text-xs font-semibold uppercase tracking-wider mb-1">
            <Layers className="w-4 h-4" />
            <span>Audit Trail</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            My Field Submissions
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Immutable log of all ballot observations submitted under your anonymous observer identity.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/submit"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-md min-h-[44px] transition-colors shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>New Observation</span>
          </Link>
        </div>
      </div>

      {errorMessage && (
        <div className="flex items-start gap-2.5 p-4 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-600" />
          <div className="flex-1 font-medium">{errorMessage}</div>
        </div>
      )}

      {/* Metrics Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold block">
            Total Observations
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1 block">
            {metrics.total.toLocaleString()}
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-emerald-700 font-semibold block">
            Valid
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-emerald-600 mt-1 block">
            {metrics.valid.toLocaleString()}
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-amber-700 font-semibold block">
            Suspicious
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1 block">
            {metrics.suspicious.toLocaleString()}
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-red-700 font-semibold block">
            Conflicts
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-1 block">
            {metrics.conflict.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
        {/* Status Tab Pills */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0" aria-label="Filter by Status">
          {[
            { id: 'ALL', label: 'All' },
            { id: 'VALID', label: 'Valid' },
            { id: 'SUSPICIOUS', label: 'Suspicious' },
            { id: 'CONFLICT', label: 'Conflict' },
            { id: 'INVALID', label: 'Invalid' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md min-h-[36px] transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search Input */}
        <div className="relative w-full md:w-72">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search candidate, station, hash..."
            className="block w-full pl-9 pr-3 py-2 min-h-[44px] text-xs text-slate-900 bg-white border border-slate-300 rounded-md placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
          />
        </div>
      </div>

      {/* Submission List */}
      {groupedSubmissions.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-xl border border-dashed border-slate-300 space-y-3">
          <FileText className="w-8 h-8 text-slate-400 mx-auto" />
          <div>
            <p className="text-base font-bold text-slate-800">No submissions found</p>
            <p className="text-xs text-slate-500 mt-1">
              {searchQuery || statusFilter !== 'ALL'
                ? 'No observations match your search criteria.'
                : 'You have not submitted any ballot observations yet.'}
            </p>
          </div>
          <div className="pt-2">
            <Link
              href="/submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded min-h-[40px] transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Submit First Observation</span>
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedSubmissions.map((group) => {
            const formattedDate = new Date(group.createdAt).toLocaleString(undefined, {
              dateStyle: 'medium',
              timeStyle: 'short',
            });

            const groupTotalVotes = group.observations.reduce(
              (sum, o) => sum + o.votes,
              0,
            );

            return (
              <div
                key={group.submissionGroupId}
                className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
              >
                {/* Card Header */}
                <div className="bg-slate-50 px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {group.position}
                      </span>
                      <span className="text-xs text-slate-400">•</span>
                      <span className="text-xs font-mono tabular-nums text-slate-600">
                        Station ID: {group.pollingStationId}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Clock className="w-3.5 h-3.5" />
                      <span className="font-mono tabular-nums">{formattedDate}</span>
                    </div>
                  </div>

                  {/* Form 34A R2 Photo Link */}
                  {group.photoUrl && (
                    <a
                      href={group.photoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-600 hover:text-blue-800 bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-200 rounded min-h-[36px] transition-colors w-fit"
                    >
                      <FileText className="w-3.5 h-3.5 text-slate-500" />
                      <span>View Form 34A Image</span>
                      <ExternalLink className="w-3 h-3 text-slate-400" />
                    </a>
                  )}
                </div>

                {/* Candidate Observations Grid */}
                <div className="p-5 space-y-4">
                  <div className="space-y-3">
                    {group.observations.map((obs) => {
                      const ver = verificationMap[obs.id];

                      return (
                        <div
                          key={obs.id}
                          className="p-4 bg-white border border-slate-200 rounded-lg space-y-3"
                        >
                          {/* Row 1: Candidate Name & Votes & Status Badge */}
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900 text-sm">
                                {obs.candidateName}
                              </span>
                            </div>

                            <div className="flex items-center gap-2.5">
                              <span className="font-mono font-bold text-base tabular-nums text-slate-900">
                                {obs.votes.toLocaleString()}{' '}
                                <span className="text-xs font-normal text-slate-500">votes</span>
                              </span>

                              <span
                                className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded font-semibold ${
                                  obs.status === ObservationStatus.VALID
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : obs.status === ObservationStatus.SUSPICIOUS
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : obs.status === ObservationStatus.CONFLICT
                                    ? 'bg-red-50 text-red-700 border border-red-200'
                                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                                }`}
                              >
                                {obs.status}
                              </span>
                            </div>
                          </div>

                          {/* Row 2: Cryptographic SHA-256 Hash */}
                          <div className="space-y-1.5 pt-1 border-t border-slate-100">
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span className="font-mono">SHA-256 Cryptographic Hash:</span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleCopyHash(obs.hash, obs.id)}
                                  className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800"
                                >
                                  {copiedHashId === obs.id ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-600" />
                                      <span className="text-emerald-600 font-semibold">Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copy</span>
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleVerifyHash(obs.id)}
                                  disabled={ver?.isVerifying}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-blue-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 px-2 py-0.5 rounded transition-colors"
                                >
                                  {ver?.isVerifying ? (
                                    <>
                                      <Loader2 className="w-3 h-3 animate-spin text-blue-600" />
                                      <span>Verifying...</span>
                                    </>
                                  ) : (
                                    <>
                                      <ShieldCheck className="w-3 h-3 text-blue-600" />
                                      <span>Verify Integrity</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>

                            <div className="font-mono text-[11px] tabular-nums text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200 break-all select-all">
                              {obs.hash}
                            </div>

                            {/* Verification Result Display */}
                            {ver && ver.verified !== undefined && (
                              <div
                                className={`text-[11px] font-mono px-2 py-1 rounded flex items-center gap-1.5 ${
                                  ver.verified
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    : 'bg-red-50 text-red-800 border border-red-200'
                                }`}
                              >
                                {ver.verified ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                                ) : (
                                  <AlertCircle className="w-3.5 h-3.5 text-red-600 flex-shrink-0" />
                                )}
                                <span>{ver.message}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Submission Group Total Footer */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>
                      {group.observations.length} candidate {group.observations.length === 1 ? 'record' : 'records'}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800">
                      Total Ballots: {groupTotalVotes.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  FileCheck,
  Building2,
  Plus,
  Trash2,
  AlertTriangle,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Users,
  Send,
  HelpCircle,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { apiClient } from '@/lib/api-client';
import { PhotoUploader } from '@/components/photo-uploader';
import {
  SubmissionReceiptModal,
  SubmissionReceiptData,
} from '@/components/submission-receipt-modal';
import { PollingStation } from '@votewatch/shared';

interface CandidateRow {
  id: string;
  candidateName: string;
  votes: string;
}

const COMMON_POSITIONS = [
  'Presidential',
  'Gubernatorial',
  'Senatorial',
  'National Assembly',
  'County Assembly',
];

function SubmitObservationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();

  const queryStationId = searchParams.get('stationId');

  // State
  const [assignedStations, setAssignedStations] = useState<PollingStation[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string>(queryStationId || '');
  const [position, setPosition] = useState<string>('Presidential');
  const [customPosition, setCustomPosition] = useState<string>('');
  const [isCustomPosition, setIsCustomPosition] = useState<boolean>(false);
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [candidates, setCandidates] = useState<CandidateRow[]>([
    { id: '1', candidateName: '', votes: '' },
    { id: '2', candidateName: '', votes: '' },
  ]);

  const [isLoadingStations, setIsLoadingStations] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Receipt modal state
  const [receiptData, setReceiptData] = useState<SubmissionReceiptData | null>(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState<boolean>(false);

  // Re-route if not authenticated
  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      router.push('/login?redirect=/submit');
    }
  }, [isAuthenticated, isAuthLoading, router]);

  // Load assigned stations
  useEffect(() => {
    async function loadAssigned() {
      if (!isAuthenticated) return;
      setIsLoadingStations(true);
      try {
        const res = await apiClient.get<PollingStation[]>('/api/polling-stations/assigned');
        const list = Array.isArray(res) ? res : [];
        setAssignedStations(list);

        // If queryStationId is in assigned list or list has entries, set default
        if (queryStationId && list.some((s) => s.id === queryStationId)) {
          setSelectedStationId(queryStationId);
        } else if (list.length > 0 && !selectedStationId) {
          setSelectedStationId(list[0].id);
        }
      } catch {
        // Handled via empty state
      } finally {
        setIsLoadingStations(false);
      }
    }

    loadAssigned();
  }, [isAuthenticated, queryStationId, selectedStationId]);

  // Selected station metadata
  const selectedStation = useMemo(() => {
    return assignedStations.find((s) => s.id === selectedStationId) || null;
  }, [assignedStations, selectedStationId]);

  // Running Vote Total
  const runningTotalVotes = useMemo(() => {
    return candidates.reduce((sum, item) => {
      const v = parseInt(item.votes, 10);
      return sum + (isNaN(v) || v < 0 ? 0 : v);
    }, 0);
  }, [candidates]);

  // Registered voter threshold calculation
  const registeredVoters = selectedStation?.registeredVoters;
  const isThresholdExceeded =
    registeredVoters !== null &&
    registeredVoters !== undefined &&
    registeredVoters > 0 &&
    runningTotalVotes > registeredVoters;

  const turnoutPercentage =
    registeredVoters && registeredVoters > 0
      ? ((runningTotalVotes / registeredVoters) * 100).toFixed(1)
      : null;

  // Candidate row handlers
  const handleAddCandidate = () => {
    setCandidates((prev) => [
      ...prev,
      { id: Date.now().toString(), candidateName: '', votes: '' },
    ]);
  };

  const handleRemoveCandidate = (id: string) => {
    if (candidates.length <= 1) return;
    setCandidates((prev) => prev.filter((c) => c.id !== id));
  };

  const handleCandidateChange = (
    id: string,
    field: 'candidateName' | 'votes',
    value: string,
  ) => {
    setCandidates((prev) =>
      prev.map((c) => (c.id === id ? { ...c, [field]: value } : c)),
    );
  };

  // Form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedStationId) {
      setFormError('Please select your assigned polling station.');
      return;
    }

    const effectivePosition = isCustomPosition ? customPosition.trim() : position;
    if (!effectivePosition) {
      setFormError('Please specify the election position.');
      return;
    }

    if (!photoUrl) {
      setFormError('Official tally sheet photo (Form 34A) is required before submitting.');
      return;
    }

    // Validate candidates
    const formattedCandidates = candidates.map((c) => ({
      candidateName: c.candidateName.trim(),
      votes: parseInt(c.votes, 10),
    }));

    for (let i = 0; i < formattedCandidates.length; i++) {
      const c = formattedCandidates[i];
      if (!c.candidateName) {
        setFormError(`Candidate #${i + 1} must have a name.`);
        return;
      }
      if (isNaN(c.votes) || c.votes < 0) {
        setFormError(`Candidate "${c.candidateName}" has an invalid vote count.`);
        return;
      }
    }

    setIsSubmitting(true);

    try {
      const response = await apiClient.post<{
        submissionGroupId: string;
        count: number;
        observations: any[];
      }>('/api/observations', {
        pollingStationId: selectedStationId,
        position: effectivePosition,
        photoUrl,
        candidates: formattedCandidates,
      });

      // Show receipt modal
      setReceiptData({
        submissionGroupId: response.submissionGroupId,
        count: response.count,
        pollingStationId: selectedStationId,
        pollingStationName: selectedStation?.name,
        position: effectivePosition,
        photoUrl,
        observations: response.observations,
      });
      setIsReceiptOpen(true);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to submit observation. Please check your data and retry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetForm = () => {
    setIsReceiptOpen(false);
    setReceiptData(null);
    setPhotoUrl('');
    setCandidates([
      { id: '1', candidateName: '', votes: '' },
      { id: '2', candidateName: '', votes: '' },
    ]);
    setFormError(null);
  };

  if (isLoadingStations) {
    return (
      <div className="min-h-[calc(100vh-140px)] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
      </div>
    );
  }

  // If observer has NO assigned stations, prompt to assign one
  if (assignedStations.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="p-3 bg-amber-50 text-amber-600 rounded-full w-14 h-14 mx-auto flex items-center justify-center border border-amber-200">
          <Building2 className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900">
          No Polling Station Assigned
        </h1>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          To maintain field integrity and prevent unverified submissions, observers must be assigned to a polling station before submitting ballot tallies.
        </p>
        <div className="pt-2">
          <Link
            href="/stations"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md min-h-[44px] transition-colors"
          >
            <span>Browse &amp; Assign Polling Station</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Receipt Modal */}
      <SubmissionReceiptModal
        isOpen={isReceiptOpen}
        onClose={handleResetForm}
        receiptData={receiptData}
      />

      {/* Header */}
      <div className="pb-6 border-b border-slate-200 space-y-1">
        <div className="flex items-center gap-2 text-blue-600 text-xs font-semibold uppercase tracking-wider">
          <FileCheck className="w-4 h-4" />
          <span>Ballot Result Ingestion</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Submit Ballot Observation
        </h1>
        <p className="text-sm text-slate-500">
          Record verified tally sheet numbers and upload the official Form 34A. Each candidate tally is hashed cryptographically upon receipt.
        </p>
      </div>

      {formError && (
        <div className="flex items-start gap-2.5 p-4 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-600" />
          <div className="flex-1 font-medium">{formError}</div>
          <button
            type="button"
            onClick={() => setFormError(null)}
            className="text-xs font-semibold px-2 py-1 rounded hover:bg-black/5"
          >
            Dismiss
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Step 1: Station & Position Details */}
        <section className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">
              1. Polling Station &amp; Contest
            </h2>
            <Link
              href="/stations"
              className="text-xs font-semibold text-blue-600 hover:text-blue-800"
            >
              Change Station Assignment
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Polling Station Selector */}
            <div>
              <label
                htmlFor="stationSelect"
                className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5"
              >
                Assigned Polling Station *
              </label>
              <select
                id="stationSelect"
                value={selectedStationId}
                onChange={(e) => setSelectedStationId(e.target.value)}
                required
                className="block w-full px-3 py-2.5 min-h-[44px] text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              >
                {assignedStations.map((station) => (
                  <option key={station.id} value={station.id}>
                    {station.name} {station.county ? `(${station.county})` : ''}
                  </option>
                ))}
              </select>

              {selectedStation && (
                <div className="mt-2 text-xs text-slate-500 space-y-0.5">
                  <div>
                    <span className="font-semibold text-slate-700">Location: </span>
                    {selectedStation.ward ? `${selectedStation.ward} Ward, ` : ''}
                    {selectedStation.county || 'County unlisted'}
                  </div>
                  <div className="flex items-center gap-1.5 font-mono tabular-nums">
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      {selectedStation.registeredVoters !== null && selectedStation.registeredVoters !== undefined
                        ? `${selectedStation.registeredVoters.toLocaleString()} Registered Voters`
                        : 'Voter registry count unrecorded'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Position Selector */}
            <div>
              <label
                htmlFor="positionSelect"
                className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5"
              >
                Electoral Contest *
              </label>
              {!isCustomPosition ? (
                <div className="space-y-2">
                  <select
                    id="positionSelect"
                    value={position}
                    onChange={(e) => {
                      if (e.target.value === 'CUSTOM') {
                        setIsCustomPosition(true);
                        setCustomPosition('');
                      } else {
                        setPosition(e.target.value);
                      }
                    }}
                    className="block w-full px-3 py-2.5 min-h-[44px] text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  >
                    {COMMON_POSITIONS.map((pos) => (
                      <option key={pos} value={pos}>
                        {pos}
                      </option>
                    ))}
                    <option value="CUSTOM">+ Enter Custom Contest / Referendum...</option>
                  </select>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={customPosition}
                      onChange={(e) => setCustomPosition(e.target.value)}
                      placeholder="e.g. Ward Representative"
                      className="block w-full px-3 py-2.5 min-h-[44px] text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomPosition(false);
                        setPosition('Presidential');
                      }}
                      className="px-3 py-2 text-xs text-slate-600 hover:text-slate-900 border border-slate-200 rounded hover:bg-slate-50 min-h-[44px]"
                    >
                      Presets
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Step 2: Form 34A Photo Upload */}
        <section className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs space-y-4">
          <div className="pb-3 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">
              2. Official Tally Sheet Photo (Form 34A)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              A cryptographic hash of this image will be stored alongside your observation on Cloudflare R2.
            </p>
          </div>

          <PhotoUploader
            onUploadComplete={(url) => setPhotoUrl(url)}
            onPhotoRemoved={() => setPhotoUrl('')}
            currentPhotoUrl={photoUrl}
            disabled={isSubmitting}
          />
        </section>

        {/* Step 3: Candidate Results & Running Counter */}
        <section className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                3. Candidate Vote Tallies
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter each candidate and their recorded valid vote count as signed on the sheet.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddCandidate}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 rounded border border-blue-200 min-h-[40px] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Candidate</span>
            </button>
          </div>

          {/* Candidate Rows */}
          <div className="space-y-3">
            {candidates.map((candidate, index) => (
              <div
                key={candidate.id}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 bg-slate-50 rounded-lg border border-slate-200"
              >
                <div className="flex items-center gap-2 flex-1">
                  <span className="font-mono text-xs font-bold text-slate-400 w-6 text-center tabular-nums">
                    #{index + 1}
                  </span>
                  <input
                    type="text"
                    required
                    placeholder="Candidate or Party Name"
                    value={candidate.candidateName}
                    onChange={(e) =>
                      handleCandidateChange(candidate.id, 'candidateName', e.target.value)
                    }
                    className="flex-1 px-3 py-2 min-h-[44px] text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>

                <div className="flex items-center gap-2 sm:w-48 pl-8 sm:pl-0">
                  <div className="relative flex-1">
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      required
                      placeholder="Votes"
                      value={candidate.votes}
                      onChange={(e) =>
                        handleCandidateChange(candidate.id, 'votes', e.target.value)
                      }
                      className="w-full px-3 py-2 min-h-[44px] text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveCandidate(candidate.id)}
                    disabled={candidates.length <= 1}
                    aria-label={`Remove Candidate #${index + 1}`}
                    className="p-2.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-white border border-transparent hover:border-slate-200 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center disabled:opacity-30 disabled:hover:text-slate-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Running Vote Total & Turnout Bar */}
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">
                  Running Vote Total
                </span>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {runningTotalVotes.toLocaleString()}
                  </span>
                  <span className="text-xs text-slate-500">recorded votes</span>
                </div>
              </div>

              {registeredVoters && registeredVoters > 0 && (
                <div className="text-left sm:text-right">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">
                    Voter Roll Benchmark
                  </span>
                  <div className="text-sm font-mono tabular-nums text-slate-700 mt-0.5">
                    {registeredVoters.toLocaleString()} registered voters ({turnoutPercentage}%)
                  </div>
                </div>
              )}
            </div>

            {/* Threshold Exceeded Warning */}
            {isThresholdExceeded && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 text-xs">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <span className="font-semibold">Turnout Threshold Exceeded:</span> Total recorded votes ({runningTotalVotes.toLocaleString()}) exceed the official registered voters count ({registeredVoters?.toLocaleString()}). This observation will be logged with a <strong className="font-mono">SUSPICIOUS</strong> status for admin audit.
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting || !photoUrl}
            className="w-full flex items-center justify-center gap-2 py-3 px-6 text-base font-bold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-lg min-h-[48px] shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Hashing &amp; Submitting Observation...</span>
              </>
            ) : (
              <>
                <Send className="w-5 h-5" />
                <span>Submit Verified Observation</span>
              </>
            )}
          </button>

          {!photoUrl && (
            <p className="text-center text-xs text-slate-500 mt-2">
              * Please capture and upload the Form 34A tally sheet image to enable submission.
            </p>
          )}
        </div>
      </form>
    </div>
  );
}

export default function SubmitObservationPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[calc(100vh-140px)] flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        </div>
      }
    >
      <SubmitObservationContent />
    </Suspense>
  );
}

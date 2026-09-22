'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  Loader2,
  Lock,
  FileText,
  Building2,
  User,
  Hash,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';

export type AllowedObservationStatus = 'VALID' | 'SUSPICIOUS' | 'INVALID';

export interface ObservationDetail {
  id: string;
  pollingStationId: string;
  position: string;
  candidateName: string;
  votes: number;
  photoUrl?: string | null;
  status: string;
  createdAt: string | Date;
  hash: string;
  station?: {
    id: string;
    name: string;
    county?: string | null;
    ward?: string | null;
    registeredVoters?: number | null;
  } | null;
  stationName?: string;
  observerUsername?: string | null;
}

export interface FlagObservationModalProps {
  observation: ObservationDetail | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (updatedObservation: any) => void;
  initialStatus?: AllowedObservationStatus;
}

export function FlagObservationModal({
  observation,
  isOpen,
  onClose,
  onSuccess,
  initialStatus,
}: FlagObservationModalProps) {
  const [selectedStatus, setSelectedStatus] = useState<AllowedObservationStatus>('VALID');
  const [comment, setComment] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (observation) {
      if (
        initialStatus &&
        (initialStatus === 'VALID' || initialStatus === 'SUSPICIOUS' || initialStatus === 'INVALID')
      ) {
        setSelectedStatus(initialStatus);
      } else if (
        observation.status === 'VALID' ||
        observation.status === 'SUSPICIOUS' ||
        observation.status === 'INVALID'
      ) {
        setSelectedStatus(observation.status as AllowedObservationStatus);
      } else {
        setSelectedStatus('VALID');
      }
      setComment('');
      setErrorMessage(null);
    }
  }, [observation, initialStatus]);

  if (!isOpen || !observation) {
    return null;
  }

  const stationDisplayName =
    observation.station?.name || observation.stationName || 'Polling Station';
  const stationLocation = [observation.station?.county, observation.station?.ward]
    .filter(Boolean)
    .join(', ');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedComment = comment.trim();
    if (!trimmedComment) {
      setErrorMessage('A justification comment is strictly required to record in the audit log.');
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await apiClient.patch<{
        status: string;
        observation: any;
      }>(`/api/admin/observations/${observation.id}`, {
        status: selectedStatus,
        comment: trimmedComment,
      });

      onSuccess(response.observation || { ...observation, status: selectedStatus });
      onClose();
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'Failed to update observation status. Please check your network and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="flag-modal-title"
    >
      <div className="relative w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden my-8">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-white">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-50 text-blue-600 rounded-lg border border-blue-200">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="flag-modal-title" className="text-base font-bold text-slate-900 leading-tight">
                Review & Flag Observation
              </h2>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                ID: {observation.id.slice(0, 16)}...
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Immutability Notice */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-xs text-slate-600">
          <Lock className="w-4 h-4 text-slate-500 flex-shrink-0" />
          <span>
            Vote tallies and observer data are cryptographically immutable. Only the verification flag can be updated.
          </span>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {errorMessage && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600" />
              <div className="flex-1">{errorMessage}</div>
            </div>
          )}

          {/* Observation Summary Card (Read-Only) */}
          <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Building2 className="w-3.5 h-3.5 text-slate-400" />
                  <span className="font-semibold text-slate-700">{stationDisplayName}</span>
                </div>
                {stationLocation && (
                  <p className="text-[11px] text-slate-500 ml-5">{stationLocation}</p>
                )}
              </div>
              <span className="px-2 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-slate-200 text-slate-800">
                {observation.position}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200">
              <div>
                <span className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold block">
                  Candidate
                </span>
                <span className="text-sm font-bold text-slate-900 block truncate">
                  {observation.candidateName}
                </span>
              </div>
              <div>
                <span className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold block">
                  Reported Votes
                </span>
                <span className="text-lg font-bold font-mono tabular-nums text-slate-900 block">
                  {observation.votes.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200 text-xs">
              <div className="flex items-center gap-1.5 text-slate-600">
                <User className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-mono truncate">
                  {observation.observerUsername || 'Anonymous Observer'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-600">
                <span className="text-slate-400">Current:</span>
                <span
                  className={`font-semibold font-mono text-[11px] px-1.5 py-0.2 rounded uppercase ${
                    observation.status === 'VALID'
                      ? 'bg-emerald-100 text-emerald-800'
                      : observation.status === 'CONFLICT'
                      ? 'bg-red-100 text-red-800'
                      : observation.status === 'SUSPICIOUS'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-200 text-slate-800'
                  }`}
                >
                  {observation.status}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 text-[10px] font-mono text-slate-400 flex items-center gap-1 truncate">
              <Hash className="w-3 h-3 flex-shrink-0" />
              <span className="truncate">{observation.hash}</span>
            </div>
          </div>

          {/* Status Selection */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Set Verification Status <span className="text-red-600">*</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setSelectedStatus('VALID')}
                className={`flex flex-col items-center justify-center p-3 rounded-lg border text-center transition-all ${
                  selectedStatus === 'VALID'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-600 font-bold'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <CheckCircle2
                  className={`w-5 h-5 mb-1 ${
                    selectedStatus === 'VALID' ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                />
                <span className="text-xs font-semibold">VALID</span>
                <span className="text-[10px] text-slate-500 mt-0.5">Include in tally</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedStatus('SUSPICIOUS')}
                className={`flex flex-col items-center justify-center p-3 rounded-lg border text-center transition-all ${
                  selectedStatus === 'SUSPICIOUS'
                    ? 'border-amber-600 bg-amber-50 text-amber-900 ring-1 ring-amber-600 font-bold'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <AlertTriangle
                  className={`w-5 h-5 mb-1 ${
                    selectedStatus === 'SUSPICIOUS' ? 'text-amber-600' : 'text-slate-400'
                  }`}
                />
                <span className="text-xs font-semibold">SUSPICIOUS</span>
                <span className="text-[10px] text-slate-500 mt-0.5">Exclude from tally</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedStatus('INVALID')}
                className={`flex flex-col items-center justify-center p-3 rounded-lg border text-center transition-all ${
                  selectedStatus === 'INVALID'
                    ? 'border-red-600 bg-red-50 text-red-900 ring-1 ring-red-600 font-bold'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <XCircle
                  className={`w-5 h-5 mb-1 ${
                    selectedStatus === 'INVALID' ? 'text-red-600' : 'text-slate-400'
                  }`}
                />
                <span className="text-xs font-semibold">INVALID</span>
                <span className="text-[10px] text-slate-500 mt-0.5">Reject count</span>
              </button>
            </div>
          </div>

          {/* Mandatory Comment */}
          <div className="space-y-1.5">
            <label
              htmlFor="status-comment"
              className="flex items-center justify-between text-xs font-semibold text-slate-700 uppercase tracking-wider"
            >
              <span>
                Audit Justification Comment <span className="text-red-600">*</span>
              </span>
              <span className="text-[10px] font-normal text-slate-500 lowercase">
                Required for SHA-256 audit ledger
              </span>
            </label>
            <div className="relative">
              <textarea
                id="status-comment"
                rows={3}
                required
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="State the audit rationale (e.g. verified against official physical Form 34A signature, discrepancy confirmed, math error)..."
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent placeholder:text-slate-400 resize-none"
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md border border-slate-200 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !comment.trim()}
              className="flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-md transition-colors disabled:opacity-50 shadow-xs"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Recording Audit Trail...</span>
                </>
              ) : (
                <>
                  <FileText className="w-4 h-4" />
                  <span>Confirm Status Update</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  FileText,
  X,
  AlertTriangle,
} from 'lucide-react';

export interface RecordedObservationItem {
  id: string;
  candidateName: string;
  votes: number;
  status: string;
  hash: string;
  createdAt?: string | Date;
}

export interface SubmissionReceiptData {
  submissionGroupId: string;
  count: number;
  pollingStationId: string;
  pollingStationName?: string;
  position: string;
  photoUrl: string;
  observations: RecordedObservationItem[];
}

export interface SubmissionReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  receiptData: SubmissionReceiptData | null;
}

export function SubmissionReceiptModal({
  isOpen,
  onClose,
  receiptData,
}: SubmissionReceiptModalProps) {
  const [copiedHashId, setCopiedHashId] = useState<string | null>(null);
  const [copiedGroupId, setCopiedGroupId] = useState<boolean>(false);

  if (!isOpen || !receiptData) {
    return null;
  }

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    if (id === 'group') {
      setCopiedGroupId(true);
      setTimeout(() => setCopiedGroupId(false), 2000);
    } else {
      setCopiedHashId(id);
      setTimeout(() => setCopiedHashId(null), 2000);
    }
  };

  const totalVotes = receiptData.observations.reduce(
    (acc, item) => acc + item.votes,
    0,
  );

  const hasSuspiciousOrConflict = receiptData.observations.some(
    (obs) => obs.status === 'SUSPICIOUS' || obs.status === 'CONFLICT',
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
    >
      <div className="relative w-full max-w-xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-8 animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-5 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-100 text-emerald-700 rounded-full border border-emerald-200 flex-shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2
                id="receipt-title"
                className="text-base font-bold text-slate-900 leading-snug"
              >
                Observation Cryptographically Recorded
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Cryptographic submission receipt &amp; SHA-256 integrity proof
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5 max-h-[calc(85vh-130px)] overflow-y-auto">
          {/* Status Warning if Suspicious or Conflict */}
          {hasSuspiciousOrConflict && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600" />
              <div>
                <span className="font-semibold">Verification Advisory:</span> One or more candidates in this submission triggered an automated flag (SUSPICIOUS or CONFLICT). It has been scheduled for admin review and tally weighting adjustments.
              </div>
            </div>
          )}

          {/* Core Metadata Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 rounded-lg border border-slate-200 text-xs">
            <div>
              <span className="text-slate-500 uppercase tracking-wider text-[10px] font-semibold block">
                Polling Station
              </span>
              <span className="font-semibold text-slate-800 text-sm">
                {receiptData.pollingStationName || receiptData.pollingStationId}
              </span>
            </div>
            <div>
              <span className="text-slate-500 uppercase tracking-wider text-[10px] font-semibold block">
                Electoral Position
              </span>
              <span className="font-semibold text-slate-800 text-sm">
                {receiptData.position}
              </span>
            </div>
            <div>
              <span className="text-slate-500 uppercase tracking-wider text-[10px] font-semibold block">
                Total Ballots Recorded
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 text-sm">
                {totalVotes.toLocaleString()} votes
              </span>
            </div>
            <div>
              <span className="text-slate-500 uppercase tracking-wider text-[10px] font-semibold block">
                Candidate Count
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 text-sm">
                {receiptData.count} candidates
              </span>
            </div>
          </div>

          {/* Submission Group ID */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 font-medium">Submission Group ID:</span>
              <button
                type="button"
                onClick={() => handleCopy(receiptData.submissionGroupId, 'group')}
                className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-mono text-[11px]"
              >
                {copiedGroupId ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-600 font-semibold">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <div className="font-mono text-xs tabular-nums text-slate-700 bg-slate-50 p-2.5 rounded border border-slate-200 break-all select-all">
              {receiptData.submissionGroupId}
            </div>
          </div>

          {/* Candidate Results & Cryptographic SHA-256 Hashes */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              Candidate Results &amp; SHA-256 Fingerprints
            </h3>
            <div className="space-y-2.5">
              {receiptData.observations.map((obs) => (
                <div
                  key={obs.id}
                  className="p-3 bg-white border border-slate-200 rounded-lg space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-slate-900 text-sm">
                      {obs.candidateName}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold tabular-nums text-slate-900 text-sm">
                        {obs.votes.toLocaleString()}
                      </span>
                      <span
                        className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded font-semibold ${
                          obs.status === 'VALID'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : obs.status === 'SUSPICIOUS'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : obs.status === 'CONFLICT'
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {obs.status}
                      </span>
                    </div>
                  </div>

                  {/* Hash row */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-mono">SHA-256 Fingerprint:</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(obs.hash, obs.id)}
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
                            <span>Copy Hash</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="font-mono text-[11px] tabular-nums text-slate-600 bg-slate-50 px-2 py-1 rounded border border-slate-200 break-all select-all">
                      {obs.hash}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Form 34A Tally Sheet Link */}
          {receiptData.photoUrl && (
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-700">
                <FileText className="w-4 h-4 text-slate-500" />
                <span className="font-medium">Form 34A Signed Result Sheet</span>
              </div>
              <a
                href={receiptData.photoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-medium"
              >
                <span>View Stored Image</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-md border border-slate-200 min-h-[44px] transition-colors"
          >
            Submit Another Observation
          </button>
          <Link
            href="/my-submissions"
            onClick={onClose}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-md min-h-[44px] transition-colors text-center"
          >
            <span>Go to My Submissions</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

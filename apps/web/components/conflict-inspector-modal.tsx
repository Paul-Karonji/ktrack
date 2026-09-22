'use client';

import React, { useState } from 'react';
import {
  X,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  Loader2,
  Building2,
  User,
  Calendar,
  Layers,
  ArrowRight,
  Maximize2,
  FileText,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { FlagObservationModal } from './flag-observation-modal';

export interface ConflictObservation {
  id: string;
  pollingStationId: string;
  position: string;
  candidateName: string;
  votes: number;
  photoUrl: string;
  status: string;
  createdAt: string | Date;
  hash: string;
  stationName?: string;
  observerUsername?: string;
  pollingStation?: {
    id: string;
    name: string;
    county?: string | null;
    ward?: string | null;
  } | null;
}

export interface ConflictRecord {
  id: string;
  observationId1: string;
  observationId2: string;
  reason: string;
  createdAt: string | Date;
  hash: string;
  observation1: ConflictObservation;
  observation2: ConflictObservation;
}

export interface ConflictInspectorModalProps {
  conflict: ConflictRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onResolved: () => void;
}

export function ConflictInspectorModal({
  conflict,
  isOpen,
  onClose,
  onResolved,
}: ConflictInspectorModalProps) {
  // Photo Zoom levels
  const [zoomA, setZoomA] = useState<number>(1);
  const [zoomB, setZoomB] = useState<number>(1);

  // Copy hash feedback
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Resolution drawer / inline status state
  const [resolutionComment, setResolutionComment] = useState<string>('');
  const [isResolving, setIsResolving] = useState<boolean>(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  // Sub-modal for specific observation flagging
  const [targetObsForModal, setTargetObsForModal] = useState<any | null>(null);
  const [isFlagModalOpen, setIsFlagModalOpen] = useState<boolean>(false);

  if (!isOpen || !conflict) {
    return null;
  }

  const obs1 = conflict.observation1;
  const obs2 = conflict.observation2;

  const stationName =
    obs1.pollingStation?.name || obs1.stationName || obs2.pollingStation?.name || 'Polling Station';
  const stationLocation = [
    obs1.pollingStation?.county || obs2.pollingStation?.county,
    obs1.pollingStation?.ward || obs2.pollingStation?.ward,
  ]
    .filter(Boolean)
    .join(', ');

  const discrepancyDelta = Math.abs(obs1.votes - obs2.votes);

  const handleCopyHash = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleZoom = (side: 'A' | 'B', action: 'in' | 'out' | 'reset') => {
    const setter = side === 'A' ? setZoomA : setZoomB;
    if (action === 'reset') {
      setter(1);
    } else if (action === 'in') {
      setter((prev) => Math.min(prev + 0.25, 3));
    } else {
      setter((prev) => Math.max(prev - 0.25, 0.75));
    }
  };

  /**
   * One-click conflict resolution handler.
   * Option 1: 'OBSERVER_1_VALID' -> obs1 is VALID, obs2 is INVALID
   * Option 2: 'OBSERVER_2_VALID' -> obs2 is VALID, obs1 is INVALID
   * Option 3: 'BOTH_SUSPICIOUS' -> obs1 is SUSPICIOUS, obs2 is SUSPICIOUS
   */
  const handleQuickResolve = async (
    mode: 'OBSERVER_1_VALID' | 'OBSERVER_2_VALID' | 'BOTH_SUSPICIOUS'
  ) => {
    const trimmedComment = resolutionComment.trim();
    if (!trimmedComment) {
      setResolveError('A resolution justification comment is required for the immutable audit log.');
      return;
    }

    setIsResolving(true);
    setResolveError(null);

    try {
      if (mode === 'OBSERVER_1_VALID') {
        await apiClient.patch(`/api/admin/observations/${obs1.id}`, {
          status: 'VALID',
          comment: `[Conflict Resolution: Approved Observer A] ${trimmedComment}`,
        });
        await apiClient.patch(`/api/admin/observations/${obs2.id}`, {
          status: 'INVALID',
          comment: `[Conflict Resolution: Observer A Approved, B Rejected] ${trimmedComment}`,
        });
      } else if (mode === 'OBSERVER_2_VALID') {
        await apiClient.patch(`/api/admin/observations/${obs2.id}`, {
          status: 'VALID',
          comment: `[Conflict Resolution: Approved Observer B] ${trimmedComment}`,
        });
        await apiClient.patch(`/api/admin/observations/${obs1.id}`, {
          status: 'INVALID',
          comment: `[Conflict Resolution: Observer B Approved, A Rejected] ${trimmedComment}`,
        });
      } else if (mode === 'BOTH_SUSPICIOUS') {
        await apiClient.patch(`/api/admin/observations/${obs1.id}`, {
          status: 'SUSPICIOUS',
          comment: `[Conflict Resolution: Flagged Both Suspicious] ${trimmedComment}`,
        });
        await apiClient.patch(`/api/admin/observations/${obs2.id}`, {
          status: 'SUSPICIOUS',
          comment: `[Conflict Resolution: Flagged Both Suspicious] ${trimmedComment}`,
        });
      }

      onResolved();
      onClose();
    } catch (err: any) {
      setResolveError(err?.message || 'Resolution failed. Please check network and try again.');
    } finally {
      setIsResolving(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/50 backdrop-blur-xs overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="conflict-inspector-title"
      >
        <div className="relative w-full max-w-6xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-6 flex flex-col max-h-[92vh]">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-white flex-shrink-0">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-red-50 text-red-600 rounded-lg border border-red-200">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2
                    id="conflict-inspector-title"
                    className="text-lg font-bold text-slate-900 leading-tight"
                  >
                    Side-by-Side Conflict Inspector
                  </h2>
                  <span className="px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded bg-red-100 text-red-800 border border-red-200">
                    Delta: {discrepancyDelta.toLocaleString()} votes
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  Conflict Record: {conflict.id.slice(0, 18)}...
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={isResolving}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Context Banner */}
          <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs flex-shrink-0">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5 text-slate-700">
                <Building2 className="w-4 h-4 text-slate-400" />
                <span className="font-semibold">{stationName}</span>
                {stationLocation && <span className="text-slate-500">({stationLocation})</span>}
              </div>
              <div className="flex items-center gap-1.5 text-slate-700">
                <Layers className="w-4 h-4 text-slate-400" />
                <span className="font-semibold">{obs1.position}</span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-700">
                <span className="text-slate-500">Candidate:</span>
                <span className="font-bold text-slate-900">{obs1.candidateName}</span>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 font-mono">
              Reason: {conflict.reason}
            </div>
          </div>

          {/* Side-by-Side Comparison Columns (Scrollable) */}
          <div className="p-6 overflow-y-auto flex-1 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Observer A Column */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs flex flex-col">
                <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-mono text-xs font-bold flex items-center justify-center">
                      A
                    </span>
                    <div>
                      <span className="text-xs font-bold text-slate-900 block">Observer A</span>
                      <span className="text-[11px] font-mono text-slate-500 block">
                        {obs1.observerUsername || 'Anonymous Observer'}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded border ${
                      obs1.status === 'VALID'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : obs1.status === 'CONFLICT'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : obs1.status === 'SUSPICIOUS'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {obs1.status}
                  </span>
                </div>

                <div className="p-4 space-y-4 flex-1">
                  {/* Reported Votes Stat */}
                  <div className="p-4 bg-blue-50/50 rounded-lg border border-blue-100 flex items-center justify-between">
                    <div>
                      <span className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold block">
                        Reported Count
                      </span>
                      <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 block">
                        {obs1.votes.toLocaleString()}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetObsForModal(obs1);
                        setIsFlagModalOpen(true);
                      }}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-800 underline"
                    >
                      Override Status
                    </button>
                  </div>

                  {/* Cloudflare R2 Tally Sheet Photo Viewer */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                        Tally Sheet Evidence
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleZoom('A', 'in')}
                          className="p-1 text-slate-600 hover:bg-slate-100 rounded border border-slate-200"
                          title="Zoom In"
                          aria-label="Zoom in Observer A photo"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleZoom('A', 'out')}
                          className="p-1 text-slate-600 hover:bg-slate-100 rounded border border-slate-200"
                          title="Zoom Out"
                          aria-label="Zoom out Observer A photo"
                        >
                          <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleZoom('A', 'reset')}
                          className="p-1 text-slate-600 hover:bg-slate-100 rounded border border-slate-200"
                          title="Reset Zoom"
                          aria-label="Reset zoom Observer A photo"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-[10px] font-mono tabular-nums text-slate-500 px-1">
                          {Math.round(zoomA * 100)}%
                        </span>
                      </div>
                    </div>

                    <div className="relative h-64 w-full bg-slate-100 rounded-lg border border-slate-200 overflow-hidden flex items-center justify-center">
                      {obs1.photoUrl ? (
                        <div
                          className="w-full h-full overflow-auto flex items-center justify-center p-2"
                          style={{ cursor: zoomA > 1 ? 'grab' : 'default' }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={obs1.photoUrl}
                            alt={`Tally sheet submitted by Observer A for ${obs1.candidateName}`}
                            className="max-w-none transition-transform duration-150 origin-center rounded object-contain"
                            style={{
                              transform: `scale(${zoomA})`,
                              maxHeight: zoomA === 1 ? '100%' : 'none',
                              maxWidth: zoomA === 1 ? '100%' : 'none',
                            }}
                          />
                        </div>
                      ) : (
                        <div className="text-center p-4 text-xs text-slate-400">
                          No tally sheet photo attached
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Metadata Strip */}
                  <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-slate-500">
                      <span>Submitted Timestamp:</span>
                      <span className="font-mono tabular-nums text-slate-700">
                        {new Date(obs1.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-slate-500">
                      <span className="flex-shrink-0">SHA-256 Hash:</span>
                      <div className="flex items-center gap-1 truncate font-mono text-[11px] text-slate-700">
                        <span className="truncate">{obs1.hash}</span>
                        <button
                          type="button"
                          onClick={() => handleCopyHash(obs1.hash, 'hashA')}
                          className="p-1 text-slate-400 hover:text-slate-700 rounded"
                          title="Copy SHA-256 hash"
                        >
                          {copiedId === 'hashA' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Observer B Column */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs flex flex-col">
                <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-slate-700 text-white font-mono text-xs font-bold flex items-center justify-center">
                      B
                    </span>
                    <div>
                      <span className="text-xs font-bold text-slate-900 block">Observer B</span>
                      <span className="text-[11px] font-mono text-slate-500 block">
                        {obs2.observerUsername || 'Anonymous Observer'}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded border ${
                      obs2.status === 'VALID'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : obs2.status === 'CONFLICT'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : obs2.status === 'SUSPICIOUS'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {obs2.status}
                  </span>
                </div>

                <div className="p-4 space-y-4 flex-1">
                  {/* Reported Votes Stat */}
                  <div className="p-4 bg-red-50/40 rounded-lg border border-red-100 flex items-center justify-between">
                    <div>
                      <span className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold block">
                        Reported Count
                      </span>
                      <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 block">
                        {obs2.votes.toLocaleString()}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetObsForModal(obs2);
                        setIsFlagModalOpen(true);
                      }}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-800 underline"
                    >
                      Override Status
                    </button>
                  </div>

                  {/* Cloudflare R2 Tally Sheet Photo Viewer */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                        Tally Sheet Evidence
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleZoom('B', 'in')}
                          className="p-1 text-slate-600 hover:bg-slate-100 rounded border border-slate-200"
                          title="Zoom In"
                          aria-label="Zoom in Observer B photo"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleZoom('B', 'out')}
                          className="p-1 text-slate-600 hover:bg-slate-100 rounded border border-slate-200"
                          title="Zoom Out"
                          aria-label="Zoom out Observer B photo"
                        >
                          <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleZoom('B', 'reset')}
                          className="p-1 text-slate-600 hover:bg-slate-100 rounded border border-slate-200"
                          title="Reset Zoom"
                          aria-label="Reset zoom Observer B photo"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-[10px] font-mono tabular-nums text-slate-500 px-1">
                          {Math.round(zoomB * 100)}%
                        </span>
                      </div>
                    </div>

                    <div className="relative h-64 w-full bg-slate-100 rounded-lg border border-slate-200 overflow-hidden flex items-center justify-center">
                      {obs2.photoUrl ? (
                        <div
                          className="w-full h-full overflow-auto flex items-center justify-center p-2"
                          style={{ cursor: zoomB > 1 ? 'grab' : 'default' }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={obs2.photoUrl}
                            alt={`Tally sheet submitted by Observer B for ${obs2.candidateName}`}
                            className="max-w-none transition-transform duration-150 origin-center rounded object-contain"
                            style={{
                              transform: `scale(${zoomB})`,
                              maxHeight: zoomB === 1 ? '100%' : 'none',
                              maxWidth: zoomB === 1 ? '100%' : 'none',
                            }}
                          />
                        </div>
                      ) : (
                        <div className="text-center p-4 text-xs text-slate-400">
                          No tally sheet photo attached
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Metadata Strip */}
                  <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-slate-500">
                      <span>Submitted Timestamp:</span>
                      <span className="font-mono tabular-nums text-slate-700">
                        {new Date(obs2.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-slate-500">
                      <span className="flex-shrink-0">SHA-256 Hash:</span>
                      <div className="flex items-center gap-1 truncate font-mono text-[11px] text-slate-700">
                        <span className="truncate">{obs2.hash}</span>
                        <button
                          type="button"
                          onClick={() => handleCopyHash(obs2.hash, 'hashB')}
                          className="p-1 text-slate-400 hover:text-slate-700 rounded"
                          title="Copy SHA-256 hash"
                        >
                          {copiedId === 'hashB' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* One-Click Resolution Control Panel */}
            <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    Administrator Conflict Resolution
                  </span>
                </div>
                <span className="text-[11px] text-slate-500">
                  Writes tamper-evident audit record with SHA-256 hash
                </span>
              </div>

              {resolveError && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600" />
                  <div className="flex-1">{resolveError}</div>
                </div>
              )}

              <div>
                <label
                  htmlFor="resolution-comment"
                  className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5"
                >
                  Mandatory Audit Resolution Comment <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="resolution-comment"
                  rows={2}
                  value={resolutionComment}
                  onChange={(e) => setResolutionComment(e.target.value)}
                  placeholder="State evidence justifying resolution (e.g. Observer A tally sheet matches stamped physical Form 34A; Observer B has numerical transcription error)..."
                  className="w-full px-3 py-2 text-xs text-slate-900 bg-white rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent placeholder:text-slate-400 resize-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={isResolving || !resolutionComment.trim()}
                  onClick={() => handleQuickResolve('OBSERVER_1_VALID')}
                  className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors disabled:opacity-50 shadow-xs"
                >
                  {isResolving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Approve Observer A (Reject B)</span>
                </button>

                <button
                  type="button"
                  disabled={isResolving || !resolutionComment.trim()}
                  onClick={() => handleQuickResolve('OBSERVER_2_VALID')}
                  className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-md transition-colors disabled:opacity-50 shadow-xs"
                >
                  {isResolving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Approve Observer B (Reject A)</span>
                </button>

                <button
                  type="button"
                  disabled={isResolving || !resolutionComment.trim()}
                  onClick={() => handleQuickResolve('BOTH_SUSPICIOUS')}
                  className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-amber-800 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-md transition-colors disabled:opacity-50"
                >
                  {isResolving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  <span>Flag Both as Suspicious</span>
                </button>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-slate-200 bg-white flex items-center justify-end flex-shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isResolving}
              className="px-4 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md border border-slate-200 transition-colors"
            >
              Close Inspector
            </button>
          </div>
        </div>
      </div>

      {/* Observation Flag Sub-modal */}
      {isFlagModalOpen && targetObsForModal && (
        <FlagObservationModal
          observation={targetObsForModal}
          isOpen={isFlagModalOpen}
          onClose={() => {
            setIsFlagModalOpen(false);
            setTargetObsForModal(null);
          }}
          onSuccess={() => {
            onResolved();
            onClose();
          }}
        />
      )}
    </>
  );
}

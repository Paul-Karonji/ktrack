'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  FileText,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Copy,
  Check,
  ShieldCheck,
  Loader2,
  RefreshCw,
  Hash,
  User,
  Clock,
  Layers,
  ChevronDown,
  ChevronRight,
  Lock,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { AdminGuard } from '@/components/admin-guard';

interface AuditLogRecord {
  id: string;
  actorId: string;
  actionType: string;
  targetId: string;
  targetTable: string;
  details?: any;
  timestamp: string | Date;
  hash: string;
  actor?: {
    id: string;
    username: string;
    role: string;
  } | null;
}

interface VerificationSummary {
  total: number;
  verified: number;
  failed: number;
  completed: boolean;
}

/**
 * Calculates SHA-256 hash using native Web Crypto API in the browser.
 */
async function computeSha256Browser(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Deterministically checks audit log hash against SHA-256 specification:
 * SHA-256(actorId + ":" + actionType + ":" + targetId + ":" + (timestamp string) + ":" + (details ? JSON.stringify(details) : ""))
 */
async function verifyAuditLogHashClient(log: AuditLogRecord): Promise<boolean> {
  const timeStr =
    log.timestamp instanceof Date ? log.timestamp.toISOString() : new Date(log.timestamp).toISOString();
  const detailsStr = log.details ? JSON.stringify(log.details) : '';
  const payload = `${log.actorId}:${log.actionType}:${log.targetId}:${timeStr}:${detailsStr}`;

  const calculated = await computeSha256Browser(payload);
  return calculated.toLowerCase() === log.hash.toLowerCase();
}

function AuditLogsPageContent() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filters & Search
  const [selectedAction, setSelectedAction] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Expandable details map
  const [expandedLogIds, setExpandedLogIds] = useState<Record<string, boolean>>({});

  // Cryptographic Hash Verification State
  const [isVerifyingAll, setIsVerifyingAll] = useState<boolean>(false);
  const [verificationMap, setVerificationMap] = useState<Record<string, boolean>>({});
  const [verificationSummary, setVerificationSummary] = useState<VerificationSummary | null>(null);

  // Copy feedback
  const [copiedHashId, setCopiedHashId] = useState<string | null>(null);

  const loadAuditLogs = useCallback(async (showLoader = true) => {
    if (showLoader) setIsLoading(true);
    else setIsRefreshing(true);
    setErrorMessage(null);

    try {
      const data = await apiClient.get<AuditLogRecord[]>('/api/admin/audit-logs');
      setLogs(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to fetch immutable audit logs.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  const handleCopyHash = (hash: string, id: string) => {
    navigator.clipboard.writeText(hash);
    setCopiedHashId(id);
    setTimeout(() => setCopiedHashId(null), 2000);
  };

  const toggleExpand = (id: string) => {
    setExpandedLogIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Distinct Action Types
  const actionTypes = useMemo(() => {
    const set = new Set<string>();
    for (const log of logs) {
      if (log.actionType) set.add(log.actionType);
    }
    return Array.from(set).sort();
  }, [logs]);

  // Filtered Logs
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      if (selectedAction !== 'ALL' && log.actionType !== selectedAction) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const actor = log.actor?.username?.toLowerCase() || log.actorId.toLowerCase();
        const action = log.actionType.toLowerCase();
        const target = log.targetTable.toLowerCase() + ' ' + log.targetId.toLowerCase();
        const hash = log.hash.toLowerCase();
        const details = log.details ? JSON.stringify(log.details).toLowerCase() : '';

        return (
          actor.includes(q) ||
          action.includes(q) ||
          target.includes(q) ||
          hash.includes(q) ||
          details.includes(q)
        );
      }

      return true;
    });
  }, [logs, selectedAction, searchQuery]);

  // Live Cryptographic Verification across all loaded records
  const handleVerifyAllHashes = async () => {
    setIsVerifyingAll(true);
    const newVerificationMap: Record<string, boolean> = {};
    let verifiedCount = 0;
    let failedCount = 0;

    for (const log of filteredLogs) {
      try {
        const isValid = await verifyAuditLogHashClient(log);
        newVerificationMap[log.id] = isValid;
        if (isValid) verifiedCount++;
        else failedCount++;
      } catch {
        newVerificationMap[log.id] = false;
        failedCount++;
      }
    }

    setVerificationMap(newVerificationMap);
    setVerificationSummary({
      total: filteredLogs.length,
      verified: verifiedCount,
      failed: failedCount,
      completed: true,
    });
    setIsVerifyingAll(false);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 bg-white min-h-[calc(100vh-140px)]">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-blue-600 text-xs font-semibold uppercase tracking-wider mb-1">
            <Lock className="w-4 h-4" />
            <span>Cryptographic Integrity</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Immutable Audit Ledger
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Append-only system record of all administrative overrides, observation submissions, and conflict resolutions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleVerifyAllHashes}
            disabled={isVerifyingAll || isLoading || filteredLogs.length === 0}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-md transition-colors shadow-xs disabled:opacity-50 min-h-[38px]"
          >
            {isVerifyingAll ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying Hashes...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Verify Cryptographic Hashes</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => loadAuditLogs(false)}
            disabled={isRefreshing || isLoading}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 rounded-md border border-slate-200 transition-colors shadow-xs disabled:opacity-50 min-h-[38px]"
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

      {/* Verification Results Banner */}
      {verificationSummary && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between gap-4 text-xs ${
            verificationSummary.failed === 0
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-3">
            {verificationSummary.failed === 0 ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0" />
            )}
            <div>
              <span className="font-bold text-sm block">
                {verificationSummary.failed === 0
                  ? 'Cryptographic Verification Succeeded'
                  : 'Tampering Alert: Hash Discrepancies Detected'}
              </span>
              <p className="mt-0.5">
                {verificationSummary.verified} of {verificationSummary.total} audit records checked match their exact SHA-256 mathematical fingerprints.
              </p>
            </div>
          </div>

          <span className="font-mono font-bold text-sm tabular-nums">
            {verificationSummary.verified}/{verificationSummary.total} Passed
          </span>
        </div>
      )}

      {/* Immutability Banner */}
      <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-slate-700 flex-shrink-0" />
          <span>
            Every record is hashed using deterministic SHA-256 digests over its actor, action, target, payload, and timestamp.
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap">
          Ledger Protocol: SHA-256
        </span>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
        <div className="flex items-center gap-2">
          <label htmlFor="action-filter" className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
            Action:
          </label>
          <select
            id="action-filter"
            value={selectedAction}
            onChange={(e) => setSelectedAction(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-900"
          >
            <option value="ALL">All Actions</option>
            {actionTypes.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
        </div>

        <div className="relative sm:w-80">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search actor, target ID, comment, or hash..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 placeholder:text-slate-400 text-slate-900"
          />
        </div>
      </div>

      {/* Ledger Table / List */}
      {isLoading ? (
        <div className="py-20 flex flex-col items-center justify-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <p className="text-xs text-slate-500 font-medium">Loading audit trail entries...</p>
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="p-12 text-center bg-slate-50 rounded-xl border border-slate-200 space-y-3">
          <div className="p-3 bg-white rounded-full border border-slate-200 w-12 h-12 mx-auto flex items-center justify-center text-slate-400">
            <FileText className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">No Audit Logs Found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {selectedAction !== 'ALL' || searchQuery
              ? 'No audit entries match your current search filters.'
              : 'No audit records have been logged yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              Showing <span className="font-bold text-slate-900 font-mono tabular-nums">{filteredLogs.length}</span>{' '}
              audit entries
            </span>
            <span className="font-mono text-[11px]">Append-Only Ledger</span>
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                    <th className="py-3.5 px-4">Action</th>
                    <th className="py-3.5 px-4">Actor</th>
                    <th className="py-3.5 px-4">Target Entity</th>
                    <th className="py-3.5 px-4">Details / Justification</th>
                    <th className="py-3.5 px-4">Timestamp</th>
                    <th className="py-3.5 px-4">SHA-256 Hash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredLogs.map((log) => {
                    const isVerified = verificationMap[log.id];
                    const isExpanded = !!expandedLogIds[log.id];

                    return (
                      <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                        {/* Action Badge */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center font-mono font-bold text-[10px] uppercase px-2 py-0.5 rounded border ${
                              log.actionType === 'FLAG_STATUS'
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : log.actionType.includes('CONFLICT')
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : log.actionType.includes('CREATE')
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {log.actionType}
                          </span>
                        </td>

                        {/* Actor */}
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">
                            {log.actor?.username || log.actorId.slice(0, 12)}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 uppercase">
                            {log.actor?.role || 'SYSTEM'}
                          </div>
                        </td>

                        {/* Target */}
                        <td className="py-3.5 px-4 whitespace-nowrap font-mono text-[11px]">
                          <div className="font-semibold text-slate-800">{log.targetTable}</div>
                          <div className="text-slate-400 text-[10px] truncate max-w-[120px]">
                            {log.targetId}
                          </div>
                        </td>

                        {/* Details */}
                        <td className="py-3.5 px-4 max-w-xs">
                          {log.details ? (
                            <div className="space-y-1">
                              {log.details.comment && (
                                <p className="text-slate-800 font-medium truncate">
                                  &quot;{log.details.comment}&quot;
                                </p>
                              )}
                              {log.details.previousStatus && log.details.newStatus && (
                                <div className="flex items-center gap-1.5 text-[11px] font-mono">
                                  <span className="line-through text-slate-400">
                                    {log.details.previousStatus}
                                  </span>
                                  <span className="text-slate-400">→</span>
                                  <span className="font-bold text-slate-900">
                                    {log.details.newStatus}
                                  </span>
                                </div>
                              )}
                              {isExpanded && (
                                <pre className="p-2 mt-2 bg-slate-900 text-slate-100 rounded text-[10px] font-mono overflow-x-auto">
                                  {JSON.stringify(log.details, null, 2)}
                                </pre>
                              )}
                              <button
                                type="button"
                                onClick={() => toggleExpand(log.id)}
                                className="text-[10px] font-semibold text-blue-600 hover:underline block"
                              >
                                {isExpanded ? 'Collapse JSON' : 'View Payload JSON'}
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400 text-[11px]">None</span>
                          )}
                        </td>

                        {/* Timestamp */}
                        <td className="py-3.5 px-4 whitespace-nowrap font-mono tabular-nums text-[11px] text-slate-500">
                          <div>{new Date(log.timestamp).toLocaleDateString()}</div>
                          <div className="text-slate-400">
                            {new Date(log.timestamp).toLocaleTimeString()}
                          </div>
                        </td>

                        {/* SHA-256 Hash */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 font-mono text-[11px]">
                            <span className="text-slate-700 truncate max-w-[120px]">
                              {log.hash}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyHash(log.hash, log.id)}
                              className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors"
                              title="Copy SHA-256 hash"
                            >
                              {copiedHashId === log.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>

                            {isVerified !== undefined && (
                              <span
                                className={`p-0.5 rounded ${
                                  isVerified ? 'text-emerald-600' : 'text-red-600'
                                }`}
                                title={isVerified ? 'Untampered: Valid' : 'Hash Mismatch!'}
                              >
                                {isVerified ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <AlertCircle className="w-3.5 h-3.5" />
                                )}
                              </span>
                            )}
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
          <div className="md:hidden space-y-3">
            {filteredLogs.map((log) => {
              const isVerified = verificationMap[log.id];
              const isExpanded = !!expandedLogIds[log.id];

              return (
                <div
                  key={log.id}
                  className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center font-mono font-bold text-[10px] uppercase px-2 py-0.5 rounded border ${
                        log.actionType === 'FLAG_STATUS'
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : log.actionType.includes('CONFLICT')
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {log.actionType}
                    </span>

                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <div>
                      <span className="text-slate-500">Actor:</span>{' '}
                      <span className="font-bold text-slate-900">
                        {log.actor?.username || log.actorId.slice(0, 10)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Target:</span>{' '}
                      <span className="font-mono text-slate-800">{log.targetTable}</span>
                    </div>
                  </div>

                  {log.details && (
                    <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-xs space-y-1">
                      {log.details.comment && (
                        <p className="font-medium text-slate-800">&quot;{log.details.comment}&quot;</p>
                      )}
                      {log.details.previousStatus && log.details.newStatus && (
                        <div className="text-[11px] font-mono">
                          {log.details.previousStatus} → {log.details.newStatus}
                        </div>
                      )}
                      {isExpanded && (
                        <pre className="p-2 mt-2 bg-slate-900 text-slate-100 rounded text-[10px] font-mono overflow-x-auto">
                          {JSON.stringify(log.details, null, 2)}
                        </pre>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleExpand(log.id)}
                        className="text-[10px] font-semibold text-blue-600 underline block"
                      >
                        {isExpanded ? 'Hide Raw JSON' : 'Show Raw JSON'}
                      </button>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[11px] font-mono">
                    <span className="text-slate-500 truncate max-w-[180px]">{log.hash}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyHash(log.hash, log.id)}
                        className="p-1 text-slate-400 hover:text-slate-700"
                      >
                        {copiedHashId === log.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {isVerified !== undefined && (
                        <span
                          className={isVerified ? 'text-emerald-600' : 'text-red-600'}
                          title={isVerified ? 'Verified' : 'Mismatch'}
                        >
                          {isVerified ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminAuditLogsPage() {
  return (
    <AdminGuard>
      <AuditLogsPageContent />
    </AdminGuard>
  );
}

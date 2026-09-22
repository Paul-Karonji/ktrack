'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  BarChart3,
  RefreshCw,
  Download,
  CheckCircle2,
  FileSpreadsheet,
  FileCode,
  Building2,
  Users,
  Trophy,
  Radio,
  Clock,
  Layers,
  Loader2,
  AlertCircle,
  Share2,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { useTallyStream } from '@/lib/use-tally-stream';
import { AdminGuard } from '@/components/admin-guard';

interface CandidateTally {
  candidateName: string;
  votes: number;
  percentage: number;
}

interface TallyResponse {
  position: string;
  totalVotes: number;
  reportingStations: number;
  candidates: CandidateTally[];
}

const DEFAULT_POSITIONS = ['Presidential', 'Governor', 'Senator', 'Member of Parliament'];

function AdminTalliesPageContent() {
  const [selectedPosition, setSelectedPosition] = useState<string>('Presidential');
  const [tallyData, setTallyData] = useState<TallyResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastStreamUpdate, setLastStreamUpdate] = useState<string | null>(null);

  // Live SSE stream connection
  const { isConnected: isSseConnected, reconnect: reconnectSse } = useTallyStream({
    onUpdate: (event) => {
      setLastStreamUpdate(new Date().toLocaleTimeString());
      // If the event matches current position or overall, re-fetch live tally
      if (!event.position || event.position === selectedPosition) {
        fetchTallies(selectedPosition, false);
      }
    },
  });

  const fetchTallies = useCallback(async (position: string, showLoader = true) => {
    if (showLoader) setIsLoading(true);
    else setIsRefreshing(true);
    setErrorMessage(null);

    try {
      const data = await apiClient.get<TallyResponse>(
        `/api/admin/tallies?position=${encodeURIComponent(position)}`
      );
      setTallyData(data);
    } catch (err: any) {
      setErrorMessage(err?.message || `Failed to fetch tally results for ${position}.`);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchTallies(selectedPosition, true);
  }, [selectedPosition, fetchTallies]);

  // Leading candidate calculation
  const leaderInfo = useMemo(() => {
    if (!tallyData || !tallyData.candidates || tallyData.candidates.length === 0) {
      return null;
    }
    const sorted = [...tallyData.candidates].sort((a, b) => b.votes - a.votes);
    const leader = sorted[0];
    const runnerUp = sorted[1];
    const margin = runnerUp ? leader.votes - runnerUp.votes : leader.votes;
    return {
      leader,
      runnerUp,
      margin,
    };
  }, [tallyData]);

  // Client-side CSV Export Generator
  const handleExportCsv = () => {
    if (!tallyData) return;

    const timestamp = new Date().toISOString();
    const rows = [
      ['VoteWatch Official Election Tallies'],
      ['Position', tallyData.position],
      ['Total Valid Ballots', tallyData.totalVotes.toString()],
      ['Stations Reporting', tallyData.reportingStations.toString()],
      ['Generated At (UTC)', timestamp],
      [],
      ['Rank', 'Candidate Name', 'Valid Votes', 'Vote Share (%)', 'Status'],
    ];

    tallyData.candidates.forEach((cand, index) => {
      rows.push([
        (index + 1).toString(),
        `"${cand.candidateName.replace(/"/g, '""')}"`,
        cand.votes.toString(),
        cand.percentage.toFixed(2),
        index === 0 && cand.votes > 0 ? 'Leading' : 'Trailing',
      ]);
    });

    const csvContent = rows.map((r) => r.join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `VoteWatch_${tallyData.position.replace(/\s+/g, '_')}_Tally_${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Client-side JSON Export Generator
  const handleExportJson = () => {
    if (!tallyData) return;

    const exportPayload = {
      system: 'VoteWatch Cryptographic Election Observation Platform',
      protocol: 'SHA-256 Validated Audit Trail',
      position: tallyData.position,
      totalValidVotes: tallyData.totalVotes,
      reportingStationsCount: tallyData.reportingStations,
      candidates: tallyData.candidates,
      exportTimestamp: new Date().toISOString(),
    };

    const jsonString = JSON.stringify(exportPayload, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `VoteWatch_${tallyData.position.replace(/\s+/g, '_')}_Tally_${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 bg-white min-h-[calc(100vh-140px)]">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-blue-600 text-xs font-semibold uppercase tracking-wider mb-1">
            <BarChart3 className="w-4 h-4" />
            <span>Official Results Tabulation</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Real-Time Vote Tallies
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Live aggregated totals summing strictly VALID observations. Excludes CONFLICT, SUSPICIOUS, and INVALID reports.
          </p>
        </div>

        {/* Live SSE Stream Badge & Actions */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 rounded-lg border border-slate-200 text-xs font-mono">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isSseConnected ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'
              }`}
            />
            <span className="text-slate-700 font-semibold">
              {isSseConnected ? 'Live SSE Stream Active' : 'Disconnected'}
            </span>
            {!isSseConnected && (
              <button
                type="button"
                onClick={reconnectSse}
                className="text-blue-600 hover:underline font-bold text-[11px]"
              >
                Reconnect
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => fetchTallies(selectedPosition, false)}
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

      {/* Position Selector Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0" aria-label="Select Race Position">
          {DEFAULT_POSITIONS.map((pos) => (
            <button
              key={pos}
              type="button"
              onClick={() => setSelectedPosition(pos)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md min-h-[40px] transition-all whitespace-nowrap ${
                selectedPosition === pos
                  ? 'bg-blue-600 text-white shadow-xs font-bold'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              {pos}
            </button>
          ))}
        </div>

        {/* Client-side Export Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!tallyData || tallyData.candidates.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 rounded-md border border-slate-200 transition-colors disabled:opacity-50 shadow-xs"
            title="Download verified results as CSV"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            disabled={!tallyData || tallyData.candidates.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 rounded-md border border-slate-200 transition-colors disabled:opacity-50 shadow-xs"
            title="Download verified results as JSON"
          >
            <FileCode className="w-4 h-4 text-blue-600" />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      {/* KPI Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold block">
            Total Valid Votes
          </span>
          <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1 block">
            {tallyData?.totalVotes.toLocaleString() ?? '0'}
          </span>
          <span className="text-[10px] text-slate-400 mt-1 block font-mono">
            Status = VALID only
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold block">
            Stations Reporting
          </span>
          <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1 block">
            {tallyData?.reportingStations.toLocaleString() ?? '0'}
          </span>
          <span className="text-[10px] text-slate-400 mt-1 block font-mono">
            Unique polling stations
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-emerald-700 font-semibold block">
            Race Leader
          </span>
          <span className="text-lg font-bold text-slate-900 mt-1 block truncate">
            {leaderInfo?.leader ? leaderInfo.leader.candidateName : 'No Votes Recorded'}
          </span>
          {leaderInfo?.leader && (
            <span className="text-[11px] text-emerald-700 font-mono font-semibold block">
              {leaderInfo.leader.percentage.toFixed(1)}% ({leaderInfo.leader.votes.toLocaleString()} votes)
            </span>
          )}
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[11px] uppercase tracking-wider text-blue-700 font-semibold block">
            Lead Margin
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1 block">
            {leaderInfo && leaderInfo.margin > 0
              ? `+${leaderInfo.margin.toLocaleString()}`
              : '0'}
          </span>
          <span className="text-[10px] text-slate-400 mt-1 block font-mono">
            Over next candidate
          </span>
        </div>
      </div>

      {/* Candidate Race Progress Bars */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-600" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
              {selectedPosition} Candidate Standing
            </span>
          </div>
          {lastStreamUpdate && (
            <span className="text-[11px] font-mono text-slate-500">
              Last Stream Event: {lastStreamUpdate}
            </span>
          )}
        </div>

        <div className="p-6">
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
              <p className="text-xs text-slate-500 font-medium">Aggregating official valid counts...</p>
            </div>
          ) : !tallyData || tallyData.candidates.length === 0 ? (
            <div className="py-12 text-center text-slate-500 text-xs">
              No validated votes have been recorded for position &quot;{selectedPosition}&quot; yet.
            </div>
          ) : (
            <div className="space-y-6">
              {tallyData.candidates.map((candidate, idx) => {
                const isLeader = idx === 0 && candidate.votes > 0;
                const percentage = candidate.percentage;

                return (
                  <div key={candidate.candidateName} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-400 w-5">
                          #{idx + 1}
                        </span>
                        <span className="text-sm font-bold text-slate-900">
                          {candidate.candidateName}
                        </span>
                        {isLeader && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Leading
                          </span>
                        )}
                      </div>

                      <div className="flex items-baseline gap-3 text-right">
                        <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                          {candidate.votes.toLocaleString()}{' '}
                          <span className="text-xs font-normal text-slate-500">votes</span>
                        </span>
                        <span className="text-sm font-bold font-mono tabular-nums text-slate-700 w-16 text-right">
                          {percentage.toFixed(2)}%
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full h-3.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200 p-0.5">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isLeader ? 'bg-blue-600' : 'bg-slate-500'
                        }`}
                        style={{ width: `${Math.max(percentage, 0.5)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Tabulation Integrity Guarantee Notice */}
      <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 space-y-1 leading-relaxed">
        <span className="font-bold text-slate-900 block">Cryptographic Tabulation Formula</span>
        <p>
          VoteWatch tallies strictly aggregate observations where <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">status = &apos;VALID&apos;</code>. Any reports flagged as <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">CONFLICT</code>, <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">SUSPICIOUS</code>, or <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">INVALID</code> are completely excluded from calculations until an authorized administrator resolves them.
        </p>
      </div>
    </div>
  );
}

export default function AdminTalliesPage() {
  return (
    <AdminGuard>
      <AdminTalliesPageContent />
    </AdminGuard>
  );
}

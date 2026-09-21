'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  MapPin,
  Search,
  Plus,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  Building2,
  Users,
  ShieldCheck,
  Filter,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { apiClient } from '@/lib/api-client';
import { PollingStation } from '@votewatch/shared';

export default function PollingStationsPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();

  const [stations, setStations] = useState<PollingStation[]>([]);
  const [assignedStations, setAssignedStations] = useState<PollingStation[]>([]);
  const [isLoadingStations, setIsLoadingStations] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [assigningStationId, setAssigningStationId] = useState<string | null>(null);

  // Register New Station State
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);
  const [isCreatingStation, setIsCreatingStation] = useState<boolean>(false);
  const [createName, setCreateName] = useState<string>('');
  const [createCounty, setCreateCounty] = useState<string>('');
  const [createWard, setCreateWard] = useState<string>('');
  const [createRegisteredVoters, setCreateRegisteredVoters] = useState<string>('');

  // Alerts
  const [alertMessage, setAlertMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Fetch all stations and observer assignments
  const loadData = useCallback(async () => {
    setIsLoadingStations(true);
    try {
      // Parallel requests: all stations + assigned stations (if authenticated)
      const [allStationsRes, assignedRes] = await Promise.all([
        apiClient.get<PollingStation[]>('/api/polling-stations').catch(() => []),
        isAuthenticated
          ? apiClient.get<PollingStation[]>('/api/polling-stations/assigned').catch(() => [])
          : Promise.resolve([]),
      ]);

      setStations(Array.isArray(allStationsRes) ? allStationsRes : []);
      setAssignedStations(Array.isArray(assignedRes) ? assignedRes : []);
    } catch (err: any) {
      setAlertMessage({
        type: 'error',
        text: err?.message || 'Failed to load polling stations.',
      });
    } finally {
      setIsLoadingStations(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthLoading) {
      loadData();
    }
  }, [isAuthLoading, loadData]);

  // Map of assigned station IDs for fast lookup
  const assignedStationIds = useMemo(() => {
    return new Set(assignedStations.map((s) => s.id));
  }, [assignedStations]);

  // Filtered station list based on search
  const filteredStations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return stations;
    return stations.filter((station) => {
      const name = station.name?.toLowerCase() || '';
      const county = station.county?.toLowerCase() || '';
      const ward = station.ward?.toLowerCase() || '';
      return name.includes(q) || county.includes(q) || ward.includes(q);
    });
  }, [stations, searchQuery]);

  // Handle Station Self-Assignment
  const handleAssign = async (stationId: string) => {
    if (!isAuthenticated) {
      router.push(`/login?redirect=/stations`);
      return;
    }

    setAssigningStationId(stationId);
    setAlertMessage(null);

    try {
      await apiClient.post('/api/observer-polling-station', {
        pollingStationId: stationId,
      });

      setAlertMessage({
        type: 'success',
        text: 'Successfully assigned to polling station.',
      });

      // Reload assigned list
      const assignedRes = await apiClient.get<PollingStation[]>('/api/polling-stations/assigned');
      setAssignedStations(Array.isArray(assignedRes) ? assignedRes : []);
    } catch (err: any) {
      setAlertMessage({
        type: 'error',
        text: err?.message || 'Failed to assign station. Please retry.',
      });
    } finally {
      setAssigningStationId(null);
    }
  };

  // Handle New Station Registration
  const handleCreateStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      router.push(`/login?redirect=/stations`);
      return;
    }

    const trimmedName = createName.trim();
    if (!trimmedName) {
      setAlertMessage({
        type: 'error',
        text: 'Polling station name is required.',
      });
      return;
    }

    setIsCreatingStation(true);
    setAlertMessage(null);

    try {
      const votersNum = createRegisteredVoters ? parseInt(createRegisteredVoters, 10) : undefined;

      const newStation = await apiClient.post<PollingStation>('/api/polling-stations', {
        name: trimmedName,
        county: createCounty.trim() || undefined,
        ward: createWard.trim() || undefined,
        registeredVoters: votersNum !== undefined && !isNaN(votersNum) ? votersNum : undefined,
      });

      // Automatically assign observer to this newly created station
      await apiClient.post('/api/observer-polling-station', {
        pollingStationId: newStation.id,
      });

      setAlertMessage({
        type: 'success',
        text: `Polling station "${newStation.name}" registered and assigned to you.`,
      });

      // Reset form
      setCreateName('');
      setCreateCounty('');
      setCreateWard('');
      setCreateRegisteredVoters('');
      setShowCreateForm(false);

      // Refresh list
      await loadData();
    } catch (err: any) {
      setAlertMessage({
        type: 'error',
        text: err?.message || 'Failed to register polling station.',
      });
    } finally {
      setIsCreatingStation(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-blue-600 text-xs font-semibold uppercase tracking-wider mb-1">
            <Building2 className="w-4 h-4" />
            <span>Field Deployment</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Polling Stations
          </h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            Select or register your assigned polling station to submit cryptographic ballot tallies and Form 34A observations.
          </p>
        </div>

        {/* Top Actions */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowCreateForm(!showCreateForm)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-md min-h-[44px] transition-colors shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Register New Station</span>
          </button>
        </div>
      </div>

      {/* Alert Banner */}
      {alertMessage && (
        <div
          className={`flex items-start gap-2.5 p-4 rounded-lg border text-sm ${
            alertMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {alertMessage.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-600 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-600 mt-0.5" />
          )}
          <div className="flex-1 font-medium">{alertMessage.text}</div>
          <button
            type="button"
            onClick={() => setAlertMessage(null)}
            className="text-xs font-semibold px-2 py-1 rounded hover:bg-black/5"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Active Assignment Prominent Banner */}
      {assignedStations.length > 0 && (
        <div className="p-5 sm:p-6 bg-slate-50 rounded-xl border border-blue-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-blue-700 uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" />
              <span>Active Assigned Polling Station</span>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {assignedStations.length} assigned
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {assignedStations.map((station) => (
              <div
                key={station.id}
                className="bg-white p-4 rounded-lg border border-slate-200 shadow-xs flex flex-col justify-between space-y-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-slate-900 text-base leading-tight">
                      {station.name}
                    </h3>
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase px-2 py-0.5 rounded font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" />
                      Assigned
                    </span>
                  </div>

                  <div className="mt-2 space-y-1 text-xs text-slate-600">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      <span>
                        {station.ward ? `${station.ward} Ward, ` : ''}
                        {station.county ? `${station.county} County` : 'Location not specified'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      <span className="font-mono tabular-nums">
                        {station.registeredVoters !== null && station.registeredVoters !== undefined
                          ? `${station.registeredVoters.toLocaleString()} Registered Voters`
                          : 'Voter registry count unrecorded'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <Link
                    href={`/submit?stationId=${station.id}`}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded min-h-[40px] transition-colors"
                  >
                    <span>Submit Observation</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Collapsible Register New Station Form */}
      {showCreateForm && (
        <div className="p-6 bg-white rounded-xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Register New Polling Station
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Add an official polling center to the registry with cryptographic hashing.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-xs text-slate-500 hover:text-slate-800 px-2 py-1 rounded"
            >
              Cancel
            </button>
          </div>

          <form onSubmit={handleCreateStation} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="createName"
                  className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1"
                >
                  Station Name *
                </label>
                <input
                  id="createName"
                  type="text"
                  required
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="e.g. Olympic Primary School Stream 1"
                  className="block w-full px-3 py-2.5 min-h-[44px] text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="createCounty"
                  className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1"
                >
                  County / Region
                </label>
                <input
                  id="createCounty"
                  type="text"
                  value={createCounty}
                  onChange={(e) => setCreateCounty(e.target.value)}
                  placeholder="e.g. Nairobi"
                  className="block w-full px-3 py-2.5 min-h-[44px] text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="createWard"
                  className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1"
                >
                  Ward / Sub-County
                </label>
                <input
                  id="createWard"
                  type="text"
                  value={createWard}
                  onChange={(e) => setCreateWard(e.target.value)}
                  placeholder="e.g. Kibra / Sarangombe"
                  className="block w-full px-3 py-2.5 min-h-[44px] text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="createRegisteredVoters"
                  className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1"
                >
                  Registered Voters on Official Roll
                </label>
                <input
                  id="createRegisteredVoters"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={createRegisteredVoters}
                  onChange={(e) => setCreateRegisteredVoters(e.target.value)}
                  placeholder="e.g. 680"
                  className="block w-full px-3 py-2.5 min-h-[44px] text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Used by the conflict engine to flag tally anomalies when votes exceed registered voters.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-md border border-slate-200 min-h-[44px] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreatingStation}
                className="inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-md min-h-[44px] transition-colors disabled:opacity-60"
              >
                {isCreatingStation ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Registering...</span>
                  </>
                ) : (
                  <span>Register &amp; Self-Assign</span>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Station Search & Registered Directory */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">
              Station Directory
            </h2>
            <span className="font-mono tabular-nums text-xs px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full font-medium">
              {filteredStations.length} {filteredStations.length === 1 ? 'station' : 'stations'}
            </span>
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-80">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, county, or ward..."
              className="block w-full pl-9 pr-3 py-2 min-h-[44px] text-sm text-slate-900 bg-white border border-slate-300 rounded-md placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
            />
          </div>
        </div>

        {/* Directory Cards */}
        {isLoadingStations ? (
          <div className="p-12 text-center bg-white rounded-xl border border-slate-200">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto mb-2" />
            <p className="text-xs text-slate-500">Loading polling stations directory...</p>
          </div>
        ) : filteredStations.length === 0 ? (
          <div className="p-12 text-center bg-slate-50 rounded-xl border border-dashed border-slate-300 space-y-3">
            <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
            <div>
              <p className="text-sm font-semibold text-slate-700">No polling stations found</p>
              <p className="text-xs text-slate-500 mt-1">
                {searchQuery
                  ? `No stations match your query "${searchQuery}".`
                  : 'No polling stations have been registered yet.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded min-h-[40px] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Register the First Station</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredStations.map((station) => {
              const isAssigned = assignedStationIds.has(station.id);
              const isAssigningThis = assigningStationId === station.id;

              return (
                <div
                  key={station.id}
                  className={`p-4 rounded-lg border transition-all flex flex-col justify-between space-y-4 ${
                    isAssigned
                      ? 'bg-blue-50/30 border-blue-200 shadow-xs'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-slate-900 text-sm leading-snug">
                        {station.name}
                      </h3>
                      {isAssigned && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase px-2 py-0.5 rounded font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 flex-shrink-0">
                          <CheckCircle2 className="w-3 h-3" />
                          Assigned
                        </span>
                      )}
                    </div>

                    <div className="space-y-1 text-xs text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                        <span>
                          {station.ward ? `${station.ward} Ward, ` : ''}
                          {station.county ? `${station.county} County` : 'Location not specified'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                        <span className="font-mono tabular-nums">
                          {station.registeredVoters !== null && station.registeredVoters !== undefined
                            ? `${station.registeredVoters.toLocaleString()} registered voters`
                            : 'Voters count unrecorded'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    {isAssigned ? (
                      <Link
                        href={`/submit?stationId=${station.id}`}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded min-h-[44px] transition-colors"
                      >
                        <span>Submit Ballot Observation</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleAssign(station.id)}
                        disabled={isAssigningThis}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:text-blue-700 bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 rounded min-h-[44px] transition-colors disabled:opacity-60"
                      >
                        {isAssigningThis ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                            <span>Assigning...</span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                            <span>Assign Myself to Station</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

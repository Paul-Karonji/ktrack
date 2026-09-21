import Link from 'next/link';
import {
  Shield,
  Check,
  AlertTriangle,
  ArrowRight,
  Lock,
  RefreshCw,
  FileText,
  Eye,
} from 'lucide-react';

export default function HomePage() {
  return (
    <div className="bg-white">
      {/* Hero Section */}
      <section className="py-16 sm:py-24 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold mb-6">
              <Shield className="w-3.5 h-3.5" />
              <span>Independent Election Observation Protocol</span>
            </div>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-tight">
              Independent, Verifiable Election Observation
            </h1>
            <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed">
              Tamper-evident vote tallying backed by cryptographic audit trails, dual-observer
              verification, and real-time conflict detection. Built to safeguard democratic
              transparency without compromise.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <Link
                href="/login"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded transition-colors"
              >
                <span>Observer Portal</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/signup"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 rounded border border-slate-200 transition-colors"
              >
                <span>Register Observer</span>
              </Link>
              <Link
                href="/admin/dashboard"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 rounded border border-slate-200 transition-colors"
              >
                <span>Admin Console</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Protocol Metrics Strip */}
      <section className="bg-slate-50 border-b border-slate-200 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            <div className="flex flex-col">
              <span className="text-xs font-mono uppercase tracking-wider text-slate-500">
                Integrity Algorithm
              </span>
              <span className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                SHA-256
              </span>
              <span className="text-xs text-slate-500 mt-0.5">Deterministic hash chaining</span>
            </div>

            <div className="flex flex-col">
              <span className="text-xs font-mono uppercase tracking-wider text-slate-500">
                Conflict Engine
              </span>
              <span className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                0-Tolerance
              </span>
              <span className="text-xs text-slate-500 mt-0.5">Automated divergence checks</span>
            </div>

            <div className="flex flex-col">
              <span className="text-xs font-mono uppercase tracking-wider text-slate-500">
                Tally Updates
              </span>
              <span className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                Live SSE
              </span>
              <span className="text-xs text-slate-500 mt-0.5">Push-based recalculation</span>
            </div>

            <div className="flex flex-col">
              <span className="text-xs font-mono uppercase tracking-wider text-slate-500">
                Observer Privacy
              </span>
              <span className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                Pseudonymous
              </span>
              <span className="text-xs text-slate-500 mt-0.5">Unlinkable credentials</span>
            </div>
          </div>
        </div>
      </section>

      {/* Core Architectural Pillars */}
      <section className="py-16 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-10">
            <h2 className="text-xs font-mono uppercase tracking-wider text-blue-600 font-semibold">
              Platform Architecture
            </h2>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              Cryptographic Safeguards at Every Stage
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* Pillar 1 */}
            <div className="p-6 bg-white rounded border border-slate-200 flex flex-col justify-between">
              <div>
                <div className="w-9 h-9 flex items-center justify-center rounded bg-blue-50 text-blue-600 border border-blue-200 mb-4">
                  <Eye className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-slate-900">Field Observation</h3>
                <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                  Mobile-first data entry with photo evidence uploads to Cloudflare R2. Multi-candidate
                  tallies captured with automatic vote sums and instant receipts.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center gap-1.5 text-xs font-semibold text-blue-600">
                <Check className="w-3.5 h-3.5 text-green-600" />
                <span>Station Assignment Verification</span>
              </div>
            </div>

            {/* Pillar 2 */}
            <div className="p-6 bg-white rounded border border-slate-200 flex flex-col justify-between">
              <div>
                <div className="w-9 h-9 flex items-center justify-center rounded bg-red-50 text-red-600 border border-red-200 mb-4">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-slate-900">Conflict Engine</h3>
                <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                  When two observers submit differing counts for the same station and candidate, both
                  submissions are instantly flagged as CONFLICT and quarantined from totals.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center gap-1.5 text-xs font-semibold text-red-600">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Automatic Quarantining</span>
              </div>
            </div>

            {/* Pillar 3 */}
            <div className="p-6 bg-white rounded border border-slate-200 flex flex-col justify-between">
              <div>
                <div className="w-9 h-9 flex items-center justify-center rounded bg-green-50 text-green-600 border border-green-200 mb-4">
                  <RefreshCw className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-slate-900">Real-Time Tallies</h3>
                <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                  Only verified, non-conflicting observations are summed into official tallies.
                  Server-Sent Events push updates instantly to connected clients.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center gap-1.5 text-xs font-semibold text-green-600">
                <Check className="w-3.5 h-3.5" />
                <span>Strict VALID-Only Summation</span>
              </div>
            </div>

            {/* Pillar 4 */}
            <div className="p-6 bg-white rounded border border-slate-200 flex flex-col justify-between">
              <div>
                <div className="w-9 h-9 flex items-center justify-center rounded bg-slate-100 text-slate-700 border border-slate-200 mb-4">
                  <Lock className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-slate-900">Immutable Audit Trail</h3>
                <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                  All administrative overrides, status transitions, and reviews require mandatory
                  justification and are permanently sealed into SHA-256 audit logs.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center gap-1.5 text-xs font-semibold text-slate-700 font-mono tabular-nums">
                <FileText className="w-3.5 h-3.5" />
                <span>Tamper-Evident Ledger</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Role Navigation Strip */}
      <section className="py-12 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Observer workflow card */}
            <div className="p-6 rounded border border-slate-200 bg-white">
              <span className="text-[11px] font-mono font-semibold uppercase px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                Field Observers
              </span>
              <h3 className="text-lg font-bold text-slate-900 mt-3">Observer Operations</h3>
              <p className="mt-1 text-sm text-slate-600">
                Register as an anonymous observer, attach to assigned polling stations, and record
                primary tally sheet counts with photo proof.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href="/stations"
                  className="px-3 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 text-slate-700 rounded border border-slate-200"
                >
                  Stations
                </Link>
                <Link
                  href="/submit"
                  className="px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded"
                >
                  Submit Observation
                </Link>
                <Link
                  href="/my-submissions"
                  className="px-3 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 text-slate-700 rounded border border-slate-200"
                >
                  My Submissions
                </Link>
              </div>
            </div>

            {/* Administrator workflow card */}
            <div className="p-6 rounded border border-slate-200 bg-white">
              <span className="text-[11px] font-mono font-semibold uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                System Administrators
              </span>
              <h3 className="text-lg font-bold text-slate-900 mt-3">Administration & Review</h3>
              <p className="mt-1 text-sm text-slate-600">
                Inspect contested counts with side-by-side photo comparison, adjudicate conflict
                flags, verify hash integrity, and monitor live tallies.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href="/admin/dashboard"
                  className="px-3 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 text-slate-700 rounded border border-slate-200"
                >
                  Dashboard
                </Link>
                <Link
                  href="/admin/conflicts"
                  className="px-3 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 text-slate-700 rounded border border-slate-200"
                >
                  Conflicts
                </Link>
                <Link
                  href="/admin/tallies"
                  className="px-3 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 text-slate-700 rounded border border-slate-200"
                >
                  Live Tallies
                </Link>
                <Link
                  href="/admin/audit-logs"
                  className="px-3 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 text-slate-700 rounded border border-slate-200"
                >
                  Audit Logs
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

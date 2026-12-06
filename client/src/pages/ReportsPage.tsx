import { CalendarCheck2, Download, Layers, TrendingUp, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { BookingStatusBadge, EventStatusBadge } from '../components/StatusBadge';
import type { ReportOverview } from '../types';

export function ReportsPage() {
  const [report, setReport] = useState<ReportOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    api.reports
      .overview()
      .then((res) => setReport(res))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load reports.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="text-center py-12 text-sm text-slate-500">Generating reports...</div>;
  }

  if (error || !report) {
    return (
      <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700">
        {error || 'Unable to load report data.'}
      </div>
    );
  }

  const { summary } = report;

  const kpis = [
    {
      label: 'Total Events',
      value: summary.totalEvents,
      sub: `${summary.publishedEvents} published · ${summary.draftEvents} draft`,
      icon: Layers,
    },
    {
      label: 'Active Registrations',
      value: summary.totalActiveBookings,
      sub: `${summary.totalAttendedBookings} checked in · ${summary.totalCancelledBookings} cancelled`,
      icon: CalendarCheck2,
    },
    {
      label: 'Capacity Utilization',
      value: `${summary.overallUtilizationPct}%`,
      sub: `${summary.totalActiveBookings} of ${summary.totalCapacity} published seats`,
      icon: TrendingUp,
    },
    {
      label: summary.totalUsers > 0 ? 'Registered Users' : 'Cancelled Bookings',
      value: summary.totalUsers > 0 ? summary.totalUsers : summary.totalCancelledBookings,
      sub: summary.totalUsers > 0 ? 'Across all system roles' : 'Seats automatically released',
      icon: Users,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports & Analytics</h1>
          <p className="text-sm text-slate-500">
            Live capacity utilization, registration breakdown, and exportable audit reports.
          </p>
        </div>
        <button
          type="button"
          onClick={() => api.reports.exportCsv()}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
        >
          <Download className="h-4 w-4" />
          Download Summary CSV
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {kpi.label}
                </span>
                <Icon className="h-4 w-4 text-indigo-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">{kpi.value}</div>
              <div className="mt-1 text-xs text-slate-500">{kpi.sub}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-base font-semibold text-slate-900 mb-4">
            Event Capacity & Registration Breakdown
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pr-4">Event</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Filled / Cap</th>
                  <th className="py-2.5 pr-4">Attended</th>
                  <th className="py-2.5">Utilization</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.eventsBreakdown.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-slate-900">{ev.title}</div>
                      <div className="text-xs text-slate-500">{ev.category}</div>
                    </td>
                    <td className="py-3 pr-4">
                      <EventStatusBadge status={ev.status} />
                    </td>
                    <td className="py-3 pr-4 text-slate-700">
                      {ev.activeCount} / {ev.capacity}
                    </td>
                    <td className="py-3 pr-4 text-slate-700">{ev.attendedCount}</td>
                    <td className="py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-24 h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full bg-indigo-600 rounded-full"
                            style={{ width: `${Math.min(100, ev.utilizationPct)}%` }}
                          />
                        </div>
                        <span className="text-xs font-medium text-slate-700">
                          {ev.utilizationPct}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="text-base font-semibold text-slate-900 mb-3">By Category</h2>
            <div className="space-y-3">
              {report.categoryBreakdown.map((cat) => {
                const pct =
                  cat.capacity > 0 ? Math.round((cat.activeBookings / cat.capacity) * 100) : 0;
                return (
                  <div key={cat.category}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700">
                        {cat.category} ({cat.eventCount})
                      </span>
                      <span className="text-slate-500">
                        {cat.activeBookings} / {cat.capacity} seats
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="text-base font-semibold text-slate-900 mb-3">Recent Bookings</h2>
            <div className="space-y-3">
              {report.recentBookings.length === 0 ? (
                <p className="text-xs text-slate-500">No bookings recorded yet.</p>
              ) : (
                report.recentBookings.map((rb) => (
                  <div
                    key={rb.id}
                    className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100 last:border-0 last:pb-0"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        {rb.participantName}
                      </div>
                      <div className="text-xs text-slate-500">{rb.eventTitle}</div>
                      <div className="text-[11px] font-mono text-slate-400">{rb.bookingCode}</div>
                    </div>
                    <BookingStatusBadge status={rb.status} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

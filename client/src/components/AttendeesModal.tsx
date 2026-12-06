import { CheckCircle2, Download, X, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import type { EventAttendee, EventItem } from '../types';
import { BookingStatusBadge } from './StatusBadge';

interface AttendeesModalProps {
  event: EventItem;
  onClose: () => void;
  onUpdated: () => void;
}

export function AttendeesModal({ event, onClose, onUpdated }: AttendeesModalProps) {
  const [attendees, setAttendees] = useState<EventAttendee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await api.events.attendees(event.id);
      setAttendees(res.bookings);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load participant list.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [event.id]);

  async function handleCheckin(bookingId: string) {
    setBusyId(bookingId);
    try {
      await api.bookings.checkin(bookingId);
      await load();
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Check-in failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(bookingId: string) {
    setBusyId(bookingId);
    try {
      await api.bookings.cancel(bookingId);
      await load();
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Cancellation failed.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col border border-slate-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Participant Roster</h2>
            <p className="text-sm text-slate-500">
              {event.title} · {event.bookedCount}/{event.capacity} seats filled
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => api.events.exportAttendeesCsv(event.id, event.title)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {error && (
            <div className="mb-4 rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          {loading ? (
            <p className="text-sm text-slate-500 py-8 text-center">Loading participant roster...</p>
          ) : attendees.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              No registrations recorded for this event yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 pr-4">Ticket</th>
                    <th className="py-2.5 pr-4">Participant</th>
                    <th className="py-2.5 pr-4">Department</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Registered</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {attendees.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4 font-mono text-xs font-semibold text-indigo-700">
                        {a.bookingCode}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="font-medium text-slate-900">{a.participantName}</div>
                        <div className="text-xs text-slate-500">{a.participantEmail}</div>
                        {a.notes && (
                          <div className="text-xs text-slate-400 italic mt-0.5">Note: {a.notes}</div>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{a.participantDepartment || '—'}</td>
                      <td className="py-3 pr-4">
                        <BookingStatusBadge status={a.status} />
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-500">
                        {new Date(a.bookedAt).toLocaleString()}
                      </td>
                      <td className="py-3 text-right">
                        {a.status === 'CONFIRMED' && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === a.id}
                              onClick={() => handleCheckin(a.id)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Check In
                            </button>
                            <button
                              type="button"
                              disabled={busyId === a.id}
                              onClick={() => handleCancel(a.id)}
                              className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Cancel
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

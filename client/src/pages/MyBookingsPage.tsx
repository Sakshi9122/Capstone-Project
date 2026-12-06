import { Calendar, MapPin, Ticket } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { BookingStatusBadge } from '../components/StatusBadge';
import type { BookingItem } from '../types';

export function MyBookingsPage() {
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  async function loadBookings() {
    setLoading(true);
    try {
      const res = await api.bookings.my();
      setBookings(res.bookings);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to load bookings.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadBookings();
  }, []);

  async function handleCancel(booking: BookingItem) {
    setBusyId(booking.id);
    setFeedback(null);
    try {
      await api.bookings.cancel(booking.id);
      setFeedback({
        type: 'success',
        message: `Booking ${booking.bookingCode} cancelled and seat released.`,
      });
      await loadBookings();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to cancel booking.',
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Booking History</h1>
        <p className="text-sm text-slate-500">
          View your confirmed tickets, past attendance, and cancelled registrations.
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-sm text-slate-500">Loading your bookings...</div>
      ) : bookings.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
          <Ticket className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm text-slate-600 font-medium">You have no bookings yet.</p>
          <p className="text-xs text-slate-400 mt-1">
            Browse published events to reserve your seat.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => (
            <div
              key={b.id}
              className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-md">
                    {b.bookingCode}
                  </span>
                  <BookingStatusBadge status={b.status} />
                  <span className="text-xs text-slate-400">
                    Booked {new Date(b.bookedAt).toLocaleDateString()}
                  </span>
                </div>

                <h3 className="text-base font-semibold text-slate-900">{b.event.title}</h3>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                    {new Date(b.event.startAt).toLocaleString(undefined, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    {b.event.location}
                  </span>
                </div>

                {b.notes && <p className="text-xs text-slate-500 italic">Note: {b.notes}</p>}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {b.status === 'CONFIRMED' && (
                  <button
                    type="button"
                    disabled={busyId === b.id}
                    onClick={() => handleCancel(b)}
                    className="rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                  >
                    {busyId === b.id ? 'Cancelling...' : 'Cancel Booking'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

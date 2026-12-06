import { Calendar, CheckCircle2, MapPin, Search, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import type { EventItem } from '../types';

const CATEGORIES = ['ALL', 'Conference', 'Workshop', 'Seminar', 'Expo', 'Townhall', 'Training'];

export function EventsPage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [notesByEvent, setNotesByEvent] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  async function loadEvents() {
    setLoading(true);
    try {
      const res = await api.events.list({ search, category, scope: 'browse' });
      setEvents(res.events);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to load events.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadEvents();
  }, [category]);

  async function handleBook(event: EventItem) {
    setBusyId(event.id);
    setFeedback(null);
    try {
      const res = await api.bookings.create(event.id, notesByEvent[event.id]?.trim() || undefined);
      setFeedback({
        type: 'success',
        message: `Seat confirmed for "${event.title}"! Ticket code: ${res.booking.bookingCode}`,
      });
      await loadEvents();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Could not complete registration.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelBooking(event: EventItem) {
    if (!event.myBooking) return;
    setBusyId(event.id);
    setFeedback(null);
    try {
      await api.bookings.cancel(event.myBooking.id);
      setFeedback({
        type: 'success',
        message: `Cancelled your registration (${event.myBooking.bookingCode}) for "${event.title}".`,
      });
      await loadEvents();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to cancel registration.',
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Published Events</h1>
          <p className="text-sm text-slate-500">
            Browse upcoming company events with real-time seat availability and duplicate protection.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void loadEvents();
            }}
            placeholder="Search by title, description, or venue..."
            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c === 'ALL' ? 'All Categories' : c}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void loadEvents()}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
        >
          Search
        </button>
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
        <div className="text-center py-12 text-sm text-slate-500">Loading events...</div>
      ) : events.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-sm text-slate-500">
          No published events match your filter criteria.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {events.map((event) => {
            const pct = Math.min(100, Math.round((event.bookedCount / event.capacity) * 100));
            const isFull = event.seatsRemaining <= 0;
            const isBooked = Boolean(event.myBooking);

            return (
              <div
                key={event.id}
                className="bg-white rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="inline-flex items-center rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                      {event.category}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        isFull ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {isFull ? 'Sold Out' : `${event.seatsRemaining} seats left`}
                    </span>
                  </div>

                  <h3 className="text-lg font-semibold text-slate-900 leading-snug">
                    {event.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 line-clamp-3">{event.description}</p>

                  <div className="mt-4 space-y-2 text-xs text-slate-600">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-slate-400 shrink-0" />
                      <span>
                        {new Date(event.startAt).toLocaleString(undefined, {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-slate-400 shrink-0" />
                      <span>{event.location}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-slate-400 shrink-0" />
                      <span>
                        {event.bookedCount} / {event.capacity} registered · Organised by{' '}
                        {event.organiserName}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isFull ? 'bg-rose-500' : pct > 80 ? 'bg-amber-500' : 'bg-indigo-600'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100">
                  {isBooked && event.myBooking ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <CheckCircle2 className="h-4 w-4" />
                          Registered ({event.myBooking.bookingCode})
                        </span>
                        <span className="font-semibold">{event.myBooking.status}</span>
                      </div>
                      {event.myBooking.status === 'CONFIRMED' && (
                        <button
                          type="button"
                          disabled={busyId === event.id}
                          onClick={() => handleCancelBooking(event)}
                          className="w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                        >
                          {busyId === event.id ? 'Cancelling...' : 'Cancel Registration'}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {!isFull && (
                        <input
                          type="text"
                          value={notesByEvent[event.id] ?? ''}
                          onChange={(e) =>
                            setNotesByEvent((prev) => ({ ...prev, [event.id]: e.target.value }))
                          }
                          placeholder="Optional note (e.g., dietary preference)"
                          className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      )}
                      <button
                        type="button"
                        disabled={isFull || busyId === event.id}
                        onClick={() => handleBook(event)}
                        className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 transition cursor-pointer disabled:cursor-not-allowed"
                      >
                        {busyId === event.id
                          ? 'Confirming Seat...'
                          : isFull
                            ? 'Event Full'
                            : 'Register for Event'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

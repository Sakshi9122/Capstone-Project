import { Ban, Edit3, Globe, Plus, Trash2, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { AttendeesModal } from '../components/AttendeesModal';
import { EventModal } from '../components/EventModal';
import { EventStatusBadge } from '../components/StatusBadge';
import type { EventItem } from '../types';

export function ManageEventsPage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingEvent, setEditingEvent] = useState<EventItem | null | undefined>(undefined);
  const [rosterEvent, setRosterEvent] = useState<EventItem | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  async function loadEvents() {
    setLoading(true);
    try {
      const res = await api.events.list({ scope: 'manage' });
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
  }, []);

  async function handlePublish(event: EventItem) {
    setFeedback(null);
    try {
      await api.events.publish(event.id);
      setFeedback({ type: 'success', message: `"${event.title}" is now published.` });
      await loadEvents();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to publish event.',
      });
    }
  }

  async function handleCancel(event: EventItem) {
    setFeedback(null);
    try {
      await api.events.cancel(event.id);
      setFeedback({
        type: 'success',
        message: `"${event.title}" was cancelled and active registrations were closed.`,
      });
      await loadEvents();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to cancel event.',
      });
    }
  }

  async function handleDelete(event: EventItem) {
    setFeedback(null);
    try {
      await api.events.remove(event.id);
      setFeedback({ type: 'success', message: `Deleted "${event.title}".` });
      await loadEvents();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to delete event.',
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Manage Events</h1>
          <p className="text-sm text-slate-500">
            Create, edit, publish, monitor seat capacity, and export participant rosters.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditingEvent(null)}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 shadow-xs cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Create Event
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
        <div className="text-center py-12 text-sm text-slate-500">Loading your events...</div>
      ) : events.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-sm text-slate-500">
          No events created yet. Click &ldquo;Create Event&rdquo; to get started.
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Event</th>
                  <th className="py-3 px-4">Schedule & Venue</th>
                  <th className="py-3 px-4">Capacity</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {events.map((ev) => {
                  const pct = Math.min(100, Math.round((ev.bookedCount / ev.capacity) * 100));
                  return (
                    <tr key={ev.id} className="hover:bg-slate-50">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">{ev.title}</div>
                        <div className="text-xs text-slate-500">
                          {ev.category} · Organiser: {ev.organiserName}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600">
                        <div>
                          {new Date(ev.startAt).toLocaleString(undefined, {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </div>
                        <div className="text-slate-400">{ev.location}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs font-medium text-slate-700">
                          {ev.bookedCount} / {ev.capacity} ({pct}%)
                        </div>
                        <div className="w-28 h-1.5 bg-slate-100 rounded-full mt-1 overflow-hidden">
                          <div
                            className="h-full bg-indigo-600 rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <EventStatusBadge status={ev.status} />
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                          <button
                            type="button"
                            onClick={() => setRosterEvent(ev)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Users className="h-3.5 w-3.5" />
                            Roster ({ev.bookedCount})
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingEvent(ev)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          {ev.status === 'DRAFT' && (
                            <button
                              type="button"
                              onClick={() => handlePublish(ev)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                            >
                              <Globe className="h-3.5 w-3.5" />
                              Publish
                            </button>
                          )}
                          {ev.status !== 'CANCELLED' && (
                            <button
                              type="button"
                              onClick={() => handleCancel(ev)}
                              className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Cancel
                            </button>
                          )}
                          {ev.bookedCount === 0 && (
                            <button
                              type="button"
                              onClick={() => handleDelete(ev)}
                              className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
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
      )}

      {editingEvent !== undefined && (
        <EventModal
          event={editingEvent}
          onClose={() => setEditingEvent(undefined)}
          onSaved={() => {
            setEditingEvent(undefined);
            void loadEvents();
          }}
        />
      )}

      {rosterEvent && (
        <AttendeesModal
          event={rosterEvent}
          onClose={() => setRosterEvent(null)}
          onUpdated={() => void loadEvents()}
        />
      )}
    </div>
  );
}

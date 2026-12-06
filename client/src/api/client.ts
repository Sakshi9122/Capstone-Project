import type {
  BookingItem,
  EventAttendee,
  EventItem,
  ManagedUser,
  ReportOverview,
  User,
  UserRole,
} from '../types';

const TOKEN_STORAGE_KEY = 'xyz_ems_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) {
        message = errBody.error;
      }
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(res.status, message);
  }

  return (await res.json()) as T;
}

async function downloadCsv(path: string, filename: string): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(`/api${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new ApiError(res.status, 'Failed to download CSV report.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  auth: {
    login(email: string, password: string) {
      return request<{ token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
    },
    register(payload: { name: string; email: string; password: string; department?: string }) {
      return request<{ token: string; user: User }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    me() {
      return request<{ user: User }>('/auth/me');
    },
  },
  events: {
    list(params?: { search?: string; category?: string; status?: string; scope?: 'browse' | 'manage' }) {
      const qs = new URLSearchParams();
      if (params?.search) qs.set('search', params.search);
      if (params?.category && params.category !== 'ALL') qs.set('category', params.category);
      if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
      if (params?.scope) qs.set('scope', params.scope);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return request<{ events: EventItem[] }>(`/events${suffix}`);
    },
    create(payload: {
      title: string;
      description: string;
      category: string;
      location: string;
      startAt: string;
      endAt: string;
      capacity: number;
      status: 'DRAFT' | 'PUBLISHED';
    }) {
      return request<{ event: EventItem }>('/events', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    update(
      id: string,
      payload: Partial<{
        title: string;
        description: string;
        category: string;
        location: string;
        startAt: string;
        endAt: string;
        capacity: number;
        status: 'DRAFT' | 'PUBLISHED' | 'CANCELLED';
      }>
    ) {
      return request<{ event: EventItem }>(`/events/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    },
    publish(id: string) {
      return request<{ event: EventItem }>(`/events/${id}/publish`, { method: 'POST' });
    },
    cancel(id: string) {
      return request<{ event: EventItem }>(`/events/${id}/cancel`, { method: 'POST' });
    },
    remove(id: string) {
      return request<{ deleted: boolean }>(`/events/${id}`, { method: 'DELETE' });
    },
    attendees(id: string) {
      return request<{ bookings: EventAttendee[] }>(`/events/${id}/bookings`);
    },
    exportAttendeesCsv(id: string, title: string) {
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
      return downloadCsv(`/events/${id}/bookings/export`, `${slug}-participants.csv`);
    },
  },
  bookings: {
    my() {
      return request<{ bookings: BookingItem[] }>('/bookings/my');
    },
    create(eventId: string, notes?: string) {
      return request<{ booking: BookingItem }>('/bookings', {
        method: 'POST',
        body: JSON.stringify({ eventId, notes }),
      });
    },
    cancel(bookingId: string) {
      return request<{ booking: { id: string; status: string } }>(`/bookings/${bookingId}/cancel`, {
        method: 'POST',
      });
    },
    checkin(bookingId: string) {
      return request<{ booking: { id: string; status: string; checkedInAt: string } }>(
        `/bookings/${bookingId}/checkin`,
        { method: 'POST' }
      );
    },
  },
  reports: {
    overview() {
      return request<ReportOverview>('/reports/overview');
    },
    exportCsv() {
      return downloadCsv('/reports/export', 'xyz-events-report.csv');
    },
  },
  users: {
    list() {
      return request<{ users: ManagedUser[] }>('/users');
    },
    create(payload: {
      name: string;
      email: string;
      password: string;
      role: UserRole;
      department?: string;
    }) {
      return request<{ user: ManagedUser }>('/users', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    update(
      id: string,
      payload: Partial<{ name: string; role: UserRole; department: string | null; isActive: boolean }>
    ) {
      return request<{ user: ManagedUser }>(`/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    },
  },
};

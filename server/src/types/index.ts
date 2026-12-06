export type UserRole = 'SUPER_ADMIN' | 'ORGANISER' | 'PARTICIPANT';
export type EventStatus = 'DRAFT' | 'PUBLISHED' | 'CANCELLED';
export type BookingStatus = 'CONFIRMED' | 'CANCELLED' | 'ATTENDED';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string | null;
}

export interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  department: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface EventRow {
  id: string;
  title: string;
  description: string;
  category: string;
  location: string;
  start_at: string;
  end_at: string;
  capacity: number;
  status: EventStatus;
  organiser_id: string;
  created_at: string;
  updated_at: string;
}

export interface BookingRow {
  id: string;
  booking_code: string;
  event_id: string;
  user_id: string;
  status: BookingStatus;
  notes: string | null;
  booked_at: string;
  cancelled_at: string | null;
  checked_in_at: string | null;
}

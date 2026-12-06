export type UserRole = 'SUPER_ADMIN' | 'ORGANISER' | 'PARTICIPANT';
export type EventStatus = 'DRAFT' | 'PUBLISHED' | 'CANCELLED';
export type BookingStatus = 'CONFIRMED' | 'CANCELLED' | 'ATTENDED';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string | null;
}

export interface ManagedUser extends User {
  isActive: boolean;
  createdAt: string;
  eventsCount?: number;
  bookingsCount?: number;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  category: string;
  location: string;
  startAt: string;
  endAt: string;
  capacity: number;
  status: EventStatus;
  organiserId: string;
  organiserName: string;
  organiserEmail: string;
  bookedCount: number;
  seatsRemaining: number;
  createdAt: string;
  updatedAt: string;
  myBooking: {
    id: string;
    bookingCode: string;
    status: BookingStatus;
  } | null;
}

export interface BookingItem {
  id: string;
  bookingCode: string;
  eventId: string;
  status: BookingStatus;
  notes: string | null;
  bookedAt: string;
  cancelledAt: string | null;
  checkedInAt: string | null;
  event: {
    id: string;
    title: string;
    category: string;
    location: string;
    startAt: string;
    endAt: string;
    status: EventStatus;
    capacity: number;
  };
}

export interface EventAttendee {
  id: string;
  bookingCode: string;
  status: BookingStatus;
  notes: string | null;
  bookedAt: string;
  cancelledAt: string | null;
  checkedInAt: string | null;
  userId: string;
  participantName: string;
  participantEmail: string;
  participantDepartment: string | null;
}

export interface ReportOverview {
  summary: {
    totalEvents: number;
    publishedEvents: number;
    draftEvents: number;
    cancelledEvents: number;
    totalCapacity: number;
    totalActiveBookings: number;
    totalConfirmedBookings: number;
    totalAttendedBookings: number;
    totalCancelledBookings: number;
    overallUtilizationPct: number;
    totalUsers: number;
  };
  eventsBreakdown: Array<{
    id: string;
    title: string;
    category: string;
    location: string;
    status: EventStatus;
    startAt: string;
    organiserName: string;
    capacity: number;
    confirmedCount: number;
    attendedCount: number;
    activeCount: number;
    cancelledCount: number;
    seatsRemaining: number;
    utilizationPct: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    eventCount: number;
    capacity: number;
    activeBookings: number;
  }>;
  recentBookings: Array<{
    id: string;
    bookingCode: string;
    status: BookingStatus;
    bookedAt: string;
    participantName: string;
    participantEmail: string;
    eventTitle: string;
  }>;
}

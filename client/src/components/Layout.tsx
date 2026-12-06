import {
  BarChart3,
  CalendarDays,
  ClipboardList,
  LogOut,
  Settings2,
  Ticket,
  Users,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';
import { RoleBadge } from './StatusBadge';

export type NavTab = 'events' | 'bookings' | 'manage' | 'reports' | 'users';

interface LayoutProps {
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  children: ReactNode;
}

export function Layout({ activeTab, onChangeTab, children }: LayoutProps) {
  const { user, logout } = useAuth();
  if (!user) return null;

  const isManager = user.role === 'SUPER_ADMIN' || user.role === 'ORGANISER';
  const isAdmin = user.role === 'SUPER_ADMIN';

  const navItems: Array<{ id: NavTab; label: string; icon: typeof CalendarDays; visible: boolean }> = [
    { id: 'events', label: 'Browse Events', icon: CalendarDays, visible: true },
    { id: 'bookings', label: 'My Bookings', icon: Ticket, visible: true },
    { id: 'manage', label: 'Manage Events', icon: Settings2, visible: isManager },
    { id: 'reports', label: 'Reports & Analytics', icon: BarChart3, visible: isManager },
    { id: 'users', label: 'Users & Roles', icon: Users, visible: isAdmin },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <span className="font-bold text-slate-900 tracking-tight">XYZ Events</span>
              <span className="hidden sm:inline text-xs text-slate-500 ml-2">
                Event Management System
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex flex-col items-end">
              <span className="text-sm font-medium text-slate-900">{user.name}</span>
              <span className="text-xs text-slate-500">{user.email}</span>
            </div>
            <RoleBadge role={user.role} />
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>

        <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex gap-1 overflow-x-auto pb-0">
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeTab(item.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition cursor-pointer ${
                    active
                      ? 'border-indigo-600 text-indigo-600'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
        </nav>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {children}
      </main>
    </div>
  );
}

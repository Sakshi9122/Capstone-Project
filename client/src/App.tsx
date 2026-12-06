import { useState } from 'react';
import { Layout, type NavTab } from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { EventsPage } from './pages/EventsPage';
import { LoginPage } from './pages/LoginPage';
import { ManageEventsPage } from './pages/ManageEventsPage';
import { MyBookingsPage } from './pages/MyBookingsPage';
import { ReportsPage } from './pages/ReportsPage';
import { UsersPage } from './pages/UsersPage';

function AuthenticatedShell() {
  const { user, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('events');

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading XYZ Events EMS...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <Layout activeTab={activeTab} onChangeTab={setActiveTab}>
      {activeTab === 'events' && <EventsPage />}
      {activeTab === 'bookings' && <MyBookingsPage />}
      {activeTab === 'manage' && <ManageEventsPage />}
      {activeTab === 'reports' && <ReportsPage />}
      {activeTab === 'users' && <UsersPage />}
    </Layout>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AuthenticatedShell />
    </AuthProvider>
  );
}

export default App;

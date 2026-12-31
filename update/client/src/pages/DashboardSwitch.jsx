import React, { useState } from 'react';
import Dashboard from './Dashboard';
import ShopDashboard from './ShopDashboard';
import { useAuth } from '../context/AuthContext';

// Puts a toggle above the existing Dashboard. The production dashboard is
// untouched and stays the default; the shop view is only offered to
// Administrators and Managers.
const DashboardSwitch = () => {
  const { user } = useAuth();
  const [view, setView] = useState('production');
  const canSeeShop = ['Administrator', 'Manager'].includes(user?.role);

  if (!canSeeShop) return <Dashboard />;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <button
          onClick={() => setView('production')}
          className={`px-3 py-1 rounded text-sm ${view === 'production' ? 'bg-green-600 text-white' : 'bg-gray-200'}`}
        >
          Production (expected profit)
        </button>
        <button
          onClick={() => setView('shop')}
          className={`px-3 py-1 rounded text-sm ${view === 'shop' ? 'bg-green-600 text-white' : 'bg-gray-200'}`}
        >
          Shop (actual sales)
        </button>
      </div>
      {view === 'production' ? <Dashboard /> : <ShopDashboard />}
    </div>
  );
};

export default DashboardSwitch;

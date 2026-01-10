import { Outlet, NavLink } from 'react-router-dom';
import { BarChart3, Clock, Settings, Wifi, WifiOff, Loader2 } from 'lucide-react';
import { useKilnStatusContext } from '../context/KilnStatusContext';
import { formatDistanceToNow } from 'date-fns';

export function Layout() {
  const { isConnected, lastFetchTime, loading } = useKilnStatusContext();

  const getTimeAgo = () => {
    if (!lastFetchTime) return 'Never';
    return formatDistanceToNow(lastFetchTime, { addSuffix: true });
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="bg-kiln-600 text-white shadow-lg sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold">Kiln Monitor</h1>
            <div className="flex items-center gap-2">
              {loading ? (
                <div className="flex items-center gap-1.5 text-kiln-200 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Connecting...</span>
                </div>
              ) : isConnected ? (
                <div className="flex items-center gap-1.5 text-green-300 text-sm">
                  <Wifi className="w-4 h-4" />
                  <span className="hidden sm:inline">Connected</span>
                  <span className="text-kiln-200 text-xs">· {getTimeAgo()}</span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-red-300 text-sm">
                  <WifiOff className="w-4 h-4" />
                  <span>Offline</span>
                  <span className="text-kiln-200 text-xs">· {getTimeAgo()}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 py-6">
        <Outlet />
      </main>

      {/* Bottom navigation */}
      <nav className="bg-white border-t border-gray-200 fixed bottom-0 left-0 right-0">
        <div className="max-w-4xl mx-auto px-4">
          <div className="flex justify-around py-2">
            <NavLink
              to="/"
              className={({ isActive }) =>
                `flex flex-col items-center px-4 font-medium py-2 text-sm rounded-lg transition-colors ${
                  isActive
                    ? 'bg-kiln-100 text-kiln-700 '
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`
              }
            >
              <BarChart3 className="w-6 h-6" />
              <span className="mt-1">Status</span>
            </NavLink>

            <NavLink
              to="/history"
              className={({ isActive }) =>
                `flex flex-col items-center px-4 font-medium py-2 text-sm rounded-lg transition-colors ${
                  isActive
                    ? 'bg-kiln-100 text-kiln-700 '
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`
              }
            >
              <Clock className="w-6 h-6" />
              <span className="mt-1">History</span>
            </NavLink>

            <NavLink
              to="/settings"
              className={({ isActive }) =>
                `flex flex-col items-center px-4 font-medium py-2 text-sm rounded-lg transition-colors ${
                  isActive
                    ? 'bg-kiln-100 text-kiln-700 '
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`
              }
            >
              <Settings className="w-6 h-6" />
              <span className="mt-1">Settings</span>
            </NavLink>
          </div>
        </div>
      </nav>

      {/* Spacer for fixed bottom nav */}
      <div className="h-20" />
    </div>
  );
}

import { Outlet, NavLink } from "react-router-dom";
import { BarChart3, Flame, Settings, Loader2 } from "lucide-react";
import { useKilnStatusContext } from "../context/KilnStatusContext";

type StatusLevel = "live" | "stale" | "error" | "offline" | "loading";

function getDataStatus(
  isConnected: boolean,
  loading: boolean,
  updatedAt: string | undefined,
): { level: StatusLevel; label: string } {
  if (loading) return { level: "loading", label: "Connecting..." };
  if (!isConnected) return { level: "offline", label: "Kiln offline" };
  if (!updatedAt) return { level: "stale", label: "Kiln no data" };

  const ageMs = Date.now() - new Date(updatedAt).getTime();
  const ageMin = Math.floor(ageMs / 60000);

  if (ageMin < 2) return { level: "live", label: "Kiln live" };
  if (ageMin < 60)
    return { level: ageMin < 5 ? "stale" : "error", label: `Kiln ${ageMin}m ago` };
  const ageHrs = Math.floor(ageMin / 60);
  return { level: "error", label: `Kiln ${ageHrs}h ago` };
}

const dotColor: Record<StatusLevel, string> = {
  live: "bg-green-400",
  stale: "bg-amber-400",
  error: "bg-red-400",
  offline: "bg-gray-400",
  loading: "",
};

export function Layout() {
  const { isConnected, loading, status } = useKilnStatusContext();
  const { level, label } = getDataStatus(
    isConnected,
    loading,
    status?.updatedAt,
  );

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="bg-kiln-600 text-white shadow-lg sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <img src="/favicon.svg" alt="" className="w-7 h-7" />
              <h1 className="text-xl font-bold">Kiln Monitor</h1>
            </div>
            <div className="flex items-center gap-2">
              {level === "loading" ? (
                <div className="flex items-center gap-1.5 text-kiln-200 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{label}</span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-sm">
                  <span className="relative flex h-2.5 w-2.5">
                    {level === "live" && (
                      <span className="absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                    )}
                    <span
                      className={`relative inline-flex h-2.5 w-2.5 rounded-full ${dotColor[level]}`}
                    />
                  </span>
                  <span
                    className={`text-xs tracking-wide font-medium select-none ${level === "live" ? "text-green-300" : level === "stale" ? "text-amber-300" : level === "offline" ? "text-gray-300" : "text-red-300"}`}
                  >
                    {label}
                  </span>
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
                    ? "bg-kiln-100 text-kiln-700 "
                    : "text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                }`
              }
            >
              <BarChart3 className="w-6 h-6" />
              <span className="mt-1">Status</span>
            </NavLink>

            <NavLink
              to="/firings"
              className={({ isActive }) =>
                `flex flex-col items-center px-4 font-medium py-2 text-sm rounded-lg transition-colors ${
                  isActive
                    ? "bg-kiln-100 text-kiln-700 "
                    : "text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                }`
              }
            >
              <Flame className="w-6 h-6" />
              <span className="mt-1">Firings</span>
            </NavLink>

            <NavLink
              to="/settings"
              className={({ isActive }) =>
                `flex flex-col items-center px-4 font-medium py-2 text-sm rounded-lg transition-colors ${
                  isActive
                    ? "bg-kiln-100 text-kiln-700 "
                    : "text-gray-500 hover:text-gray-700 hover:bg-gray-50"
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

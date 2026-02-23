import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import type { FiringListResponse } from "@kiln-monitor/shared";
import { format } from "date-fns";
import {
  Clock,
  Flame,
  BarChart3,
  ClipboardList,
  Snowflake,
  Thermometer,
  CheckCircle,
  AlertCircle,
  Loader2,
  Calendar,
  StickyNote,
} from "lucide-react";

export function History() {
  const [data, setData] = useState<FiringListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchFirings() {
      try {
        const result = await api.getFirings();
        setData(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load firings");
      } finally {
        setLoading(false);
      }
    }
    fetchFirings();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 text-kiln-600 animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-4">
        <p className="text-red-700">{error}</p>
      </div>
    );
  }

  if (!data || data.sessions.length === 0) {
    return (
      <div className="text-center py-12">
        <ClipboardList className="mx-auto h-12 w-12 text-gray-400" />
        <h3 className="mt-2 text-sm font-medium text-gray-900">
          No firings yet
        </h3>
        <p className="mt-1 text-sm text-gray-500">
          Firing data will appear here once the CRON job starts logging.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-gray-900">Firings</h2>
      <p className="text-sm text-gray-500">{data.total} firings recorded</p>

      <div className="space-y-3">
        {data.sessions.map((session) => (
          <Link
            key={session.id}
            to={`/firings/${session.id}`}
            className="block bg-white rounded-lg shadow p-4 hover:shadow-md transition-shadow"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="font-semibold text-gray-900">
                  {session.program_name || "Unknown Program"}
                </p>
                <p className="text-sm text-gray-500 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  {format(new Date(session.started_at), "MMM d, yyyy h:mm a")}
                </p>
              </div>
              <StatusBadge status={session.status} />
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-gray-500">
              {session.firingDuration && (
                <span className="flex items-center gap-1">
                  <Flame className="w-4 h-4" />
                  {session.firingDuration}
                </span>
              )}
              {session.coolingDuration && (
                <span className="flex items-center gap-1 text-amber-600">
                  <Snowflake className="w-4 h-4" />
                  {session.coolingDuration} cooling
                </span>
              )}
              {session.duration && (
                <span className="flex items-center gap-1 ">
                  <Clock className="w-4 h-4" />
                  {session.duration} total
                </span>
              )}
              {session.max_temp_reached && (
                <span className="flex items-center gap-1">
                  <Thermometer className="w-4 h-4" />
                  {session.max_temp_reached}°F max
                </span>
              )}
              <span className="flex items-center gap-1">
                <BarChart3 className="w-4 h-4" />
                {session.dataPointCount} points
              </span>
              {session.noteCount > 0 && (
                <span className="flex items-center gap-1 text-indigo-600">
                  <StickyNote className="w-4 h-4" />
                  {session.noteCount} {session.noteCount === 1 ? 'note' : 'notes'}
                </span>
              )}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { color: string; icon: React.ReactNode }> = {
    firing: {
      color: "bg-status-firing text-white",
      icon: <Flame className="w-3 h-3" />,
    },
    cooling: {
      color: "bg-amber-500 text-white",
      icon: <Snowflake className="w-3 h-3" />,
    },
    complete: {
      color: "bg-status-complete text-white",
      icon: <CheckCircle className="w-3 h-3" />,
    },
    error: {
      color: "bg-status-error text-white",
      icon: <AlertCircle className="w-3 h-3" />,
    },
  };

  const { color, icon } = config[status] || {
    color: "bg-gray-200",
    icon: null,
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${color}`}
    >
      {icon}
      {status}
    </span>
  );
}

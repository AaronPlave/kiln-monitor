import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import type { FiringListResponse } from '@kiln-monitor/shared';
import { format } from 'date-fns';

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
        setError(err instanceof Error ? err.message : 'Failed to load firings');
      } finally {
        setLoading(false);
      }
    }
    fetchFirings();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-kiln-600" />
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
        <svg
          className="mx-auto h-12 w-12 text-gray-400"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
          />
        </svg>
        <h3 className="mt-2 text-sm font-medium text-gray-900">No firings yet</h3>
        <p className="mt-1 text-sm text-gray-500">
          Firing data will appear here once the CRON job starts logging.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-gray-900">Firing History</h2>
      <p className="text-sm text-gray-500">{data.total} firings recorded</p>

      <div className="space-y-3">
        {data.sessions.map((session) => (
          <Link
            key={session.id}
            to={`/history/${session.id}`}
            className="block bg-white rounded-lg shadow p-4 hover:shadow-md transition-shadow"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="font-semibold text-gray-900">
                  {session.program_name || 'Unknown Program'}
                </p>
                <p className="text-sm text-gray-500">
                  {format(new Date(session.started_at), 'MMM d, yyyy h:mm a')}
                </p>
              </div>
              <StatusBadge status={session.status} />
            </div>

            <div className="mt-2 flex items-center gap-4 text-sm text-gray-500">
              {session.duration && (
                <span className="flex items-center gap-1">
                  <ClockIcon />
                  {session.duration}
                </span>
              )}
              {session.max_temp_reached && (
                <span className="flex items-center gap-1">
                  <TempIcon />
                  {session.max_temp_reached}°F max
                </span>
              )}
              <span className="flex items-center gap-1">
                <DataIcon />
                {session.dataPointCount} points
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    firing: 'bg-status-firing text-white',
    complete: 'bg-status-complete text-white',
    error: 'bg-status-error text-white',
  };

  return (
    <span className={`px-2 py-0.5 rounded text-xs font-medium ${colors[status] || 'bg-gray-200'}`}>
      {status}
    </span>
  );
}

function ClockIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

function TempIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
    </svg>
  );
}

function DataIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  );
}

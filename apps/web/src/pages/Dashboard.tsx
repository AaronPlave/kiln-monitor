import { Link } from 'react-router-dom';
import { useKilnStatus } from '../hooks/useKilnStatus';
import { useNotifications, useStatusNotifications } from '../hooks/useNotifications';
import { StatusCard } from '../components/StatusCard';
import { TemperatureDisplay } from '../components/TemperatureDisplay';
import { FiringProgress } from '../components/FiringProgress';

export function Dashboard() {
  const { status, loading, error, refresh } = useKilnStatus();
  const { enabled } = useNotifications();

  // Trigger notifications on status changes
  useStatusNotifications(status, enabled);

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
        <button
          onClick={refresh}
          className="mt-2 text-sm text-red-600 underline"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!status) {
    return (
      <div className="text-center py-8 text-gray-500">
        No kiln data available
      </div>
    );
  }

  const { kiln, status: kilnStatus, activeSessionId, updatedAt } = status;
  const isFiring = kilnStatus.mode === 'Firing';

  return (
    <div className="space-y-6">
      {/* Kiln name and status */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">{kiln.name}</h2>
          <p className="text-sm text-gray-500">SN: {kiln.serialNumber}</p>
        </div>
        <StatusBadge mode={kilnStatus.mode} />
      </div>

      {/* Temperature display */}
      <TemperatureDisplay
        t1={kilnStatus.temperatures.t1}
        t2={kilnStatus.temperatures.t2}
        t3={kilnStatus.temperatures.t3}
        setPoint={kilnStatus.setPoint}
      />

      {/* Firing info (only show when firing) */}
      {isFiring && (
        <div className="space-y-3">
          <FiringProgress
            program={kilnStatus.program}
            segment={kilnStatus.segment}
            firingTime={kilnStatus.firingTime}
            holdRemaining={kilnStatus.holdRemaining}
            estimatedTimeRemaining={kilnStatus.estimatedTimeRemaining}
          />
          {activeSessionId && (
            <Link
              to={`/history/${activeSessionId}`}
              className="flex items-center justify-center gap-2 w-full bg-kiln-600 hover:bg-kiln-700 text-white font-medium py-3 px-4 rounded-lg transition-colors"
            >
              <ChartIcon />
              View Live Chart
            </Link>
          )}
        </div>
      )}

      {/* Status cards */}
      <div className="grid grid-cols-2 gap-4">
        <StatusCard
          label="Set Point"
          value={kilnStatus.setPoint ? `${kilnStatus.setPoint}°F` : '--'}
        />
        <StatusCard
          label="Average Temp"
          value={`${kilnStatus.temperatures.average}°F`}
        />
      </div>

      {/* Error display */}
      {kilnStatus.error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-red-700 font-medium">Error</p>
          <p className="text-red-600">{kilnStatus.error}</p>
        </div>
      )}

      {/* Last updated */}
      <p className="text-xs text-gray-400 text-center">
        Last updated: {new Date(updatedAt).toLocaleString()}
      </p>
    </div>
  );
}

function StatusBadge({ mode }: { mode: string }) {
  const colors: Record<string, string> = {
    Firing: 'bg-status-firing text-white',
    Complete: 'bg-status-complete text-white',
    Error: 'bg-status-error text-white',
    Idle: 'bg-status-idle text-white',
  };

  return (
    <span className={`px-3 py-1 rounded-full text-sm font-medium ${colors[mode] || colors.Idle}`}>
      {mode}
    </span>
  );
}

function ChartIcon() {
  return (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
    </svg>
  );
}

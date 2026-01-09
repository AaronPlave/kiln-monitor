import {
  formatTimeString,
  getEstimatedCompletion,
  calculateProgress,
} from '../lib/time';

interface FiringProgressProps {
  program: string | null;
  segment: string | null;
  firingTime: string | null;
  holdRemaining: string | null;
  estimatedTimeRemaining: string | null;
}

export function FiringProgress({
  program,
  segment,
  firingTime,
  holdRemaining,
  estimatedTimeRemaining,
}: FiringProgressProps) {
  const progress = calculateProgress(firingTime, estimatedTimeRemaining);
  const completion = getEstimatedCompletion(estimatedTimeRemaining);

  return (
    <div className="bg-white rounded-lg shadow p-4 space-y-4">
      {/* Program name and segment */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-gray-500">Program</p>
          <p className="text-lg font-semibold text-gray-900">{program || 'Unknown'}</p>
        </div>
        {segment && (
          <span className="bg-status-firing text-white px-3 py-1 rounded-full text-sm font-medium">
            {segment}
          </span>
        )}
      </div>

      {/* Progress bar */}
      <div className="space-y-1">
        <div className="flex justify-between text-xs text-gray-500">
          <span>{progress}% complete</span>
          <span>{formatTimeString(estimatedTimeRemaining)} remaining</span>
        </div>
        <div className="h-3 bg-gray-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-status-firing to-orange-400 transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Estimated completion */}
      {completion && (
        <div className="bg-kiln-50 rounded-lg p-3 text-center">
          <p className="text-xs text-kiln-600 uppercase tracking-wide">Estimated Completion</p>
          <p className="text-2xl font-bold text-kiln-700">{completion.time}</p>
          <p className="text-sm text-kiln-600">{completion.date}</p>
        </div>
      )}

      {/* Time info grid */}
      <div className="grid grid-cols-2 gap-4 pt-2 border-t border-gray-100">
        <TimeInfo label="Time Elapsed" value={formatTimeString(firingTime)} />
        <TimeInfo label="Hold Remaining" value={formatTimeString(holdRemaining)} />
      </div>
    </div>
  );
}

function TimeInfo({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="text-center">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-lg font-semibold text-gray-700">{value}</p>
    </div>
  );
}

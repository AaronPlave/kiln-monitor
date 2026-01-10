import { format } from 'date-fns';
import {
  formatTimeString,
  getEstimatedCompletion,
  calculateProgress,
  formatScheduleDeviation,
} from '../lib/time';

interface Segment {
  num: number;
  targetTemp: number | null;
  rampRate: number | null;
  holdMinutes: number;
}

interface FiringProgressProps {
  program: string | null;
  segment: string | null;
  firingTime: string | null;
  holdRemaining: string | null;
  estimatedTimeRemaining: string | null;
  scheduleDeviation?: number | null;
  startedAt?: Date | null;
  // Optional: for segment progress calculation
  segments?: Segment[];
  currentTemp?: number;
  previousSegmentTemp?: number;
}

// Parse segment string like "Ramp 2 of 6" or "Hold 1 of 6"
function parseSegment(segmentStr: string | null): { num: number; phase: 'Ramp' | 'Hold'; total: number } | null {
  if (!segmentStr) return null;
  const match = segmentStr.match(/(Ramp|Hold)\s+(\d+)\s+of\s+(\d+)/i);
  if (match) {
    return {
      num: parseInt(match[2], 10),
      phase: match[1] as 'Ramp' | 'Hold',
      total: parseInt(match[3], 10),
    };
  }
  return null;
}

// Calculate segment progress percentage using temperature-based approach
function calculateSegmentProgress(
  parsedSegment: { num: number; phase: 'Ramp' | 'Hold'; total: number } | null,
  segments: Segment[] | undefined,
  currentTemp: number | undefined,
  previousSegmentTemp: number | undefined,
  holdRemaining: string | null
): number | null {
  if (!parsedSegment || !segments || segments.length === 0) return null;

  const segmentData = segments.find(s => s.num === parsedSegment.num);
  if (!segmentData) return null;

  // For holds, use holdRemaining which is more accurate
  if (parsedSegment.phase === 'Hold') {
    if (!holdRemaining || segmentData.holdMinutes <= 0) return null;

    const parts = holdRemaining.split(':').map(Number);
    let remainingMinutes = 0;
    if (parts.length === 2) {
      remainingMinutes = parts[0] < 60 && parts[1] < 60
        ? parts[0] + parts[1] / 60
        : parts[0] * 60 + parts[1];
    } else if (parts.length === 1) {
      remainingMinutes = parts[0];
    }

    const totalMinutes = segmentData.holdMinutes;
    const elapsed = totalMinutes - remainingMinutes;
    return Math.min(100, Math.max(0, Math.round((elapsed / totalMinutes) * 100)));
  }

  // For ramps, calculate based on how close current temp is to target
  if (currentTemp === undefined || segmentData.targetTemp === null) return null;

  // Get the starting temp for this segment (previous segment's target or provided value)
  let startTemp = previousSegmentTemp ?? 70;
  if (parsedSegment.num > 1) {
    const prevSegment = segments.find(s => s.num === parsedSegment.num - 1);
    if (prevSegment && prevSegment.targetTemp !== null) {
      startTemp = prevSegment.targetTemp;
    }
  }

  const targetTemp = segmentData.targetTemp;
  const totalRange = Math.abs(targetTemp - startTemp);

  if (totalRange < 1) return 100; // Already at target

  // Calculate progress as: how close are we to target vs total range
  // This works whether ramping up or down
  const distanceFromTarget = Math.abs(targetTemp - currentTemp);
  const progress = ((totalRange - distanceFromTarget) / totalRange) * 100;

  return Math.min(100, Math.max(0, Math.round(progress)));
}

export function FiringProgress({
  program,
  segment,
  firingTime,
  holdRemaining,
  estimatedTimeRemaining,
  scheduleDeviation,
  startedAt,
  segments,
  currentTemp,
  previousSegmentTemp,
}: FiringProgressProps) {
  const progress = calculateProgress(firingTime, estimatedTimeRemaining);
  const completion = getEstimatedCompletion(estimatedTimeRemaining);
  const deviation = formatScheduleDeviation(scheduleDeviation ?? null);
  const parsedSegment = parseSegment(segment);
  const segmentProgress = calculateSegmentProgress(parsedSegment, segments, currentTemp, previousSegmentTemp, holdRemaining ?? null);

  return (
    <div className="bg-white rounded-lg shadow p-4 space-y-4">
      {/* Program name and segment */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-gray-500">Program</p>
          <p className="text-lg font-semibold text-gray-900">{program || 'Unknown'}</p>
        </div>
        {segment && (
          <div className="flex items-center gap-2">
            <span className="bg-status-firing text-white px-3 py-1 rounded-full text-sm font-medium">
              {segment}
            </span>
            {segmentProgress !== null && (
              <span className="text-sm font-semibold text-orange-600">
                {segmentProgress}%
              </span>
            )}
          </div>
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
        {deviation && (
          <div className="flex justify-center pt-1">
            <span
              className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                deviation.status === 'ahead'
                  ? 'bg-green-100 text-green-700'
                  : deviation.status === 'behind'
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-gray-100 text-gray-600'
              }`}
            >
              {deviation.text}
            </span>
          </div>
        )}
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
      <div className="grid grid-cols-3 gap-4 pt-2 border-t border-gray-100">
        <TimeInfo label="Started" value={startedAt ? format(startedAt, 'MMM d, h:mm a') : '--'} />
        <TimeInfo label="Elapsed" value={formatTimeString(firingTime)} />
        <TimeInfo label="Hold Left" value={formatTimeString(holdRemaining)} />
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

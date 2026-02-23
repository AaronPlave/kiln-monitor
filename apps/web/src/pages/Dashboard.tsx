import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { LineChart, Flame, CheckCircle, AlertCircle, Circle, Loader2, Snowflake, Power, PowerOff } from 'lucide-react';
import { format } from 'date-fns';
import { useKilnStatusContext } from '../context/KilnStatusContext';
import { useNotifications, useStatusNotifications } from '../hooks/useNotifications';
import { StatusCard } from '../components/StatusCard';
import { TemperatureDisplay } from '../components/TemperatureDisplay';
import { FiringProgress } from '../components/FiringProgress';
import { MiniChart } from '../components/MiniChart';
import { api } from '../lib/api';

import { calculateScheduleDeviation, minutesToTimeString } from '../lib/time';

// Format duration in minutes to human-readable string
function formatDuration(minutes: number): string {
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${mins}m`;
}

interface ChartDataPoint {
  timestamp: string;
  t1: number | null;
  t2: number | null;
  t3: number | null;
  avg: number | null;
  setPoint: number | null;
}

interface Segment {
  num: number;
  targetTemp: number | null;
  rampRate: number | null;
  holdMinutes: number;
}

interface ExpectedPoint {
  minutesFromStart: number;
  expectedTemp: number;
  rampRate: number;
}

function generateExpectedProfile(segments: Segment[], startingTemp: number | null): ExpectedPoint[] {
  const points: ExpectedPoint[] = [];
  let currentMinutes = 0;

  // Use actual starting temp from Bartlett API, or fall back to room temp
  let currentTemp = startingTemp ?? 70;

  points.push({ minutesFromStart: 0, expectedTemp: currentTemp, rampRate: 0 });

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    // Skip if no target temp
    if (segment.targetTemp === null) continue;

    // Calculate ramp time for all segments (including segment 1)
    const tempDiff = segment.targetTemp - currentTemp;

    // Handle ramp rate: 0 or null means "FULL" (instant/very fast ramp)
    const effectiveRampRate = (segment.rampRate === null || segment.rampRate === 0)
      ? 9999
      : segment.rampRate;

    const rampMinutes = Math.abs(tempDiff) / (effectiveRampRate / 60);

    if (rampMinutes > 0.1) {
      currentMinutes += rampMinutes;
      points.push({
        minutesFromStart: currentMinutes,
        expectedTemp: segment.targetTemp,
        rampRate: effectiveRampRate,
      });
    } else if (tempDiff !== 0) {
      points.push({
        minutesFromStart: currentMinutes,
        expectedTemp: segment.targetTemp,
        rampRate: effectiveRampRate,
      });
    }

    // Add hold time
    if (segment.holdMinutes > 0) {
      currentMinutes += segment.holdMinutes;
      points.push({
        minutesFromStart: currentMinutes,
        expectedTemp: segment.targetTemp,
        rampRate: 0, // Hold - no ramp
      });
    }

    currentTemp = segment.targetTemp;
  }

  return points;
}

function getExpectedAtMinute(
  minutesFromStart: number,
  expectedProfile: ExpectedPoint[]
): { expectedTemp: number; rampRate: number } | null {
  if (expectedProfile.length === 0) return null;

  for (let i = 0; i < expectedProfile.length - 1; i++) {
    const curr = expectedProfile[i];
    const next = expectedProfile[i + 1];

    if (minutesFromStart >= curr.minutesFromStart && minutesFromStart <= next.minutesFromStart) {
      const ratio = (minutesFromStart - curr.minutesFromStart) / (next.minutesFromStart - curr.minutesFromStart);
      const expectedTemp = Math.round(curr.expectedTemp + ratio * (next.expectedTemp - curr.expectedTemp));
      return { expectedTemp, rampRate: next.rampRate };
    }
  }

  const last = expectedProfile[expectedProfile.length - 1];
  if (minutesFromStart >= last.minutesFromStart) {
    return { expectedTemp: last.expectedTemp, rampRate: 0 };
  }

  return null;
}

export function Dashboard() {
  const { status, loading, error, refresh } = useKilnStatusContext();
  const { enabled } = useNotifications();
  const [chartData, setChartData] = useState<ChartDataPoint[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [sessionStartTime, setSessionStartTime] = useState<Date | null>(null);
  const [sessionEndTime, setSessionEndTime] = useState<Date | null>(null);
  const [programName, setProgramName] = useState<string | null>(null);
  const [startingTemp, setStartingTemp] = useState<number | null>(null);

  // Trigger notifications on status changes
  useStatusNotifications(status, enabled);

  // Fetch chart data when there's an active firing session
  useEffect(() => {
    async function fetchChartData() {
      if (!status?.activeSessionId) {
        setChartData([]);
        setSegments([]);
        setSessionStartTime(null);
        setSessionEndTime(null);
        setProgramName(null);
        setStartingTemp(null);
        return;
      }
      try {
        const result = await api.getChartData(status.activeSessionId);
        setChartData(result.data);
        setSegments(result.segments);
        setSessionStartTime(new Date(result.session.startedAt));
        setSessionEndTime(result.session.endedAt ? new Date(result.session.endedAt) : null);
        setProgramName(result.session.programName);
        setStartingTemp(result.session.startingTemp);
      } catch {
        // Silently fail - chart is optional
        setChartData([]);
        setSegments([]);
        setSessionStartTime(null);
        setSessionEndTime(null);
        setProgramName(null);
        setStartingTemp(null);
      }
    }
    fetchChartData();
  }, [status?.activeSessionId]);

  // Calculate elapsed minutes from actual start time (more reliable than Bartlett's firingTime which can reset)
  const elapsedMinutes = sessionStartTime
    ? Math.floor((Date.now() - sessionStartTime.getTime()) / 60000)
    : null;

  // Calculate schedule deviation using controller's setpoint as the expected temp.
  // The setpoint is what the kiln controller actually expects right now, which accounts
  // for initialization delays and real ramp timing (unlike our linear interpolation model).
  const scheduleDeviation = (() => {
    if (!status || segments.length === 0) return null;

    const setPoint = status.status.setPoint;
    if (!setPoint) return null;

    // Parse current segment to determine phase and ramp rate
    const segmentStr = status.status.segment;
    if (!segmentStr) return null;

    const match = segmentStr.match(/(Ramp|Hold)\s+(\d+)\s+of\s+(\d+)/i);
    if (!match || match[1].toLowerCase() === 'hold') return null;

    const segNum = parseInt(match[2], 10);
    const segment = segments.find(s => s.num === segNum);
    if (!segment?.rampRate || segment.rampRate === 0) return null;

    const actualTemp = status.status.temperatures.average;
    return calculateScheduleDeviation(actualTemp, setPoint, segment.rampRate);
  })();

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

  const { kiln, status: kilnStatus, activeSessionId, activeSessionStatus } = status;
  const isFiring = kilnStatus.mode === 'Firing';
  const isCooling = activeSessionStatus === 'cooling';
  const isIdle = !isFiring && !isCooling;

  return (
    <div className="space-y-6">
      {/* Kiln name and status */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">{kiln.name}</h2>
          <p className="text-sm text-gray-500">SN: {kiln.serialNumber}</p>
        </div>
        <StatusBadge mode={kilnStatus.mode} sessionStatus={status.activeSessionStatus} isIdle={isIdle} />
      </div>

      {/* Temperature display (hide when idle) */}
      {!isIdle && (
        <TemperatureDisplay
          t1={kilnStatus.temperatures.t1}
          t2={kilnStatus.temperatures.t2}
          t3={kilnStatus.temperatures.t3}
          setPoint={kilnStatus.setPoint}
        />
      )}

      {/* Firing info (only show when firing) */}
      {isFiring && (
        <div className="space-y-3">
          <FiringProgress
            program={kilnStatus.program}
            segment={kilnStatus.segment}
            firingTime={minutesToTimeString(elapsedMinutes) ?? kilnStatus.firingTime}
            holdRemaining={kilnStatus.holdRemaining}
            estimatedTimeRemaining={kilnStatus.estimatedTimeRemaining}
            scheduleDeviation={scheduleDeviation}
            startedAt={sessionStartTime}
            segments={segments}
            currentTemp={kilnStatus.temperatures.average}
            previousSegmentTemp={startingTemp ?? undefined}
          />
          {chartData.length > 0 && <MiniChart data={chartData} minutes={15} />}
          {activeSessionId && (
            <Link
              to={`/firings/${activeSessionId}`}
              className="flex items-center justify-center gap-2 w-full bg-kiln-600 hover:bg-kiln-700 text-white font-medium py-3 px-4 rounded-lg transition-colors"
            >
              <LineChart className="w-5 h-5" />
              View Live Chart
            </Link>
          )}
        </div>
      )}

      {/* Idle state (show when not firing and not cooling) */}
      {isIdle && (
        <div className="bg-white rounded-lg shadow p-4 space-y-3">
          <div className="flex items-center justify-center gap-3 py-4">
            <PowerOff className="w-8 h-8 text-gray-400" />
            <div className="text-center">
              <p className="text-lg font-medium text-gray-700">Kiln is idle</p>
              <p className="text-sm text-gray-500">No active firing session</p>
            </div>
          </div>
        </div>
      )}

      {/* Cooling info (show when cooling) */}
      {isCooling && (
        <div className="space-y-3">
          {/* Cooling progress card */}
          <div className="bg-white rounded-lg shadow p-4 space-y-4">
            {/* Program name and status */}
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Program</p>
                <p className="text-lg font-semibold text-gray-900">{programName || 'Unknown'}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 bg-amber-100 text-amber-700 px-3 py-1 rounded-full text-sm font-medium">
                <Snowflake className="w-4 h-4" />
                Cooling
              </span>
            </div>

            {/* Cooling message */}
            <div className="bg-amber-50 rounded-lg p-3 text-center">
              <p className="text-sm text-amber-700">
                Kiln is cooling down. Safe to open at 200°F.
              </p>
            </div>

            {/* Time info grid */}
            <div className="grid grid-cols-4 gap-2 pt-2 border-t border-gray-100">
              <div className="text-center">
                <p className="text-xs text-gray-500">Started</p>
                <p className="text-base font-semibold text-gray-700">
                  {sessionStartTime ? format(sessionStartTime, 'MMM d, h:mma') : '--'}
                </p>
              </div>
              <div className="text-center">
                <p className="text-xs text-gray-500">Fired</p>
                <p className="text-base font-semibold text-gray-700">
                  {sessionStartTime && sessionEndTime
                    ? formatDuration(Math.floor((sessionEndTime.getTime() - sessionStartTime.getTime()) / 60000))
                    : '--'}
                </p>
              </div>
              <div className="text-center">
                <p className="text-xs text-amber-600">Cooling</p>
                <p className="text-base font-semibold text-amber-600">
                  {sessionEndTime
                    ? formatDuration(Math.floor((Date.now() - sessionEndTime.getTime()) / 60000))
                    : '--'}
                </p>
              </div>
              <div className="text-center">
                <p className="text-xs text-gray-500">Total</p>
                <p className="text-base font-semibold text-gray-700">
                  {sessionStartTime
                    ? formatDuration(Math.floor((Date.now() - sessionStartTime.getTime()) / 60000))
                    : '--'}
                </p>
              </div>
            </div>
          </div>

          {chartData.length > 0 && <MiniChart data={chartData} minutes={30} />}
          {activeSessionId && (
            <Link
              to={`/firings/${activeSessionId}`}
              className="flex items-center justify-center gap-2 w-full bg-amber-500 hover:bg-amber-600 text-white font-medium py-3 px-4 rounded-lg transition-colors"
            >
              <LineChart className="w-5 h-5" />
              View Firing Chart
            </Link>
          )}
        </div>
      )}

      {/* Status cards (hide when idle) */}
      {!isIdle && (
        <div className="grid grid-cols-2 gap-4">
          <StatusCard
            label="Set Point"
            value={isCooling || !kilnStatus.setPoint ? '--' : `${kilnStatus.setPoint}°F`}
          />
          <StatusCard
            label="Average Temp"
            value={`${kilnStatus.temperatures.average}°F`}
          />
        </div>
      )}

      {/* Error display */}
      {kilnStatus.error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-red-700 font-medium">Error</p>
          <p className="text-red-600">{kilnStatus.error}</p>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ mode, sessionStatus, isIdle }: { mode: string; sessionStatus?: string | null; isIdle?: boolean }) {
  // Priority: idle > cooling > mode
  const displayMode = isIdle ? 'Idle' : sessionStatus === 'cooling' ? 'Cooling' : mode;

  const config: Record<string, { color: string; icon: React.ReactNode }> = {
    Firing: {
      color: 'bg-status-firing text-white',
      icon: <Flame className="w-4 h-4" />,
    },
    Cooling: {
      color: 'bg-amber-500 text-white',
      icon: <Snowflake className="w-4 h-4" />,
    },
    Complete: {
      color: 'bg-status-complete text-white',
      icon: <CheckCircle className="w-4 h-4" />,
    },
    Error: {
      color: 'bg-status-error text-white',
      icon: <AlertCircle className="w-4 h-4" />,
    },
    Idle: {
      color: 'bg-status-idle text-white',
      icon: <Circle className="w-4 h-4" />,
    },
  };

  const { color, icon } = config[displayMode] || config.Idle;

  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-medium ${color}`}>
      {icon}
      {displayMode}
    </span>
  );
}


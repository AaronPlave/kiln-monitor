import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { format } from 'date-fns';
import { api } from '../lib/api';

interface ChartData {
  session: { id: string; programName: string; startedAt: string; endedAt: string | null };
  data: Array<{
    timestamp: string;
    t1: number | null;
    t2: number | null;
    t3: number | null;
    avg: number | null;
    setPoint: number | null;
  }>;
  segments: Array<{
    num: number;
    targetTemp: number | null;
    rampRate: number | null;
    holdMinutes: number;
  }>;
}

interface ExpectedPoint {
  minutesFromStart: number;
  expectedTemp: number;
}

function generateExpectedProfile(
  segments: ChartData['segments'],
  startTemp: number = 70
): ExpectedPoint[] {
  const points: ExpectedPoint[] = [];
  let currentTemp = startTemp;
  let currentMinutes = 0;

  points.push({ minutesFromStart: 0, expectedTemp: currentTemp });

  for (const segment of segments) {
    if (segment.targetTemp === null || segment.rampRate === null) continue;

    const tempDiff = segment.targetTemp - currentTemp;
    const rampMinutes = Math.abs(tempDiff) / (segment.rampRate / 60);

    if (rampMinutes > 0) {
      currentMinutes += rampMinutes;
      points.push({ minutesFromStart: currentMinutes, expectedTemp: segment.targetTemp });
    }

    if (segment.holdMinutes > 0) {
      currentMinutes += segment.holdMinutes;
      points.push({ minutesFromStart: currentMinutes, expectedTemp: segment.targetTemp });
    }

    currentTemp = segment.targetTemp;
  }

  return points;
}

function mergeExpectedWithActual(
  actualData: Array<{ timestamp: string; [key: string]: unknown }>,
  expectedProfile: ExpectedPoint[],
  startTime: Date
): Array<{ timestamp: string; expectedTemp: number | null; [key: string]: unknown }> {
  return actualData.map((point) => {
    const pointTime = new Date(point.timestamp);
    const minutesFromStart = (pointTime.getTime() - startTime.getTime()) / 60000;

    let expectedTemp: number | null = null;

    for (let i = 0; i < expectedProfile.length - 1; i++) {
      const curr = expectedProfile[i];
      const next = expectedProfile[i + 1];

      if (minutesFromStart >= curr.minutesFromStart && minutesFromStart <= next.minutesFromStart) {
        const ratio = (minutesFromStart - curr.minutesFromStart) / (next.minutesFromStart - curr.minutesFromStart);
        expectedTemp = Math.round(curr.expectedTemp + ratio * (next.expectedTemp - curr.expectedTemp));
        break;
      }
    }

    if (expectedTemp === null && expectedProfile.length > 0) {
      const last = expectedProfile[expectedProfile.length - 1];
      if (minutesFromStart >= last.minutesFromStart) {
        expectedTemp = last.expectedTemp;
      }
    }

    return { ...point, expectedTemp };
  });
}

export function FiringDetail() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<ChartData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchData() {
      if (!id) return;
      try {
        const result = await api.getChartData(id);
        setData(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load firing data');
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-kiln-600" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-4">
        <p className="text-red-700">{error || 'Firing not found'}</p>
        <Link to="/history" className="mt-2 text-sm text-red-600 underline">
          Back to history
        </Link>
      </div>
    );
  }

  const { session, data: chartData, segments } = data;

  // Generate expected profile from segments
  const startTemp = chartData.length > 0
    ? Math.round(((chartData[0].t1 ?? 70) + (chartData[0].t2 ?? 70) + (chartData[0].t3 ?? 70)) / 3)
    : 70;
  const expectedProfile = generateExpectedProfile(segments, startTemp);
  const startTime = new Date(session.startedAt);

  // Merge expected with actual data
  const dataWithExpected = mergeExpectedWithActual(chartData, expectedProfile, startTime);

  // Format data for chart
  const formattedData = dataWithExpected.map((point) => ({
    ...point,
    time: format(new Date(point.timestamp), 'HH:mm'),
    fullTime: format(new Date(point.timestamp), 'MMM d, HH:mm'),
  }));

  return (
    <div className="space-y-6">
      {/* Back button and header */}
      <div className="flex items-center gap-4">
        <Link
          to="/history"
          className="p-2 rounded-full hover:bg-gray-100"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </Link>
        <div>
          <h2 className="text-xl font-bold text-gray-900">
            {session.programName || 'Unknown Program'}
          </h2>
          <p className="text-sm text-gray-500">
            {format(new Date(session.startedAt), 'MMMM d, yyyy h:mm a')}
          </p>
        </div>
      </div>

      {/* Chart */}
      <div className="bg-white rounded-lg shadow p-4">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Temperature Profile</h3>
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={formattedData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis
                dataKey="time"
                stroke="#6b7280"
                fontSize={12}
                interval="preserveStartEnd"
              />
              <YAxis
                stroke="#6b7280"
                fontSize={12}
                domain={[0, 'auto']}
                tickFormatter={(value) => `${value}°`}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const data = payload[0].payload;
                    return (
                      <div className="bg-white shadow-lg rounded p-3 border">
                        <p className="text-sm font-medium">{data.fullTime}</p>
                        <p className="text-sm text-blue-600">Zone 1: {data.t1}°F</p>
                        <p className="text-sm text-green-600">Zone 2: {data.t2}°F</p>
                        <p className="text-sm text-purple-600">Zone 3: {data.t3}°F</p>
                        {data.setPoint && (
                          <p className="text-sm text-orange-600">Target: {data.setPoint}°F</p>
                        )}
                        {data.expectedTemp && (
                          <p className="text-sm text-pink-600">Expected: {data.expectedTemp}°F</p>
                        )}
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Legend />
              <Line
                type="monotone"
                dataKey="t1"
                name="Zone 1"
                stroke="#3b82f6"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="t2"
                name="Zone 2"
                stroke="#10b981"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="t3"
                name="Zone 3"
                stroke="#8b5cf6"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="stepAfter"
                dataKey="setPoint"
                name="Target"
                stroke="#f97316"
                strokeWidth={1}
                strokeDasharray="5 5"
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="expectedTemp"
                name="Expected"
                stroke="#ec4899"
                strokeWidth={2}
                strokeDasharray="3 3"
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Program segments */}
      {segments.length > 0 && (
        <div className="bg-white rounded-lg shadow p-4">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Program Segments</h3>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead>
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    Segment
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    Ramp
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    Target
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    Hold
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {segments.map((seg) => (
                  <tr key={seg.num}>
                    <td className="px-4 py-2 text-sm text-gray-900">{seg.num}</td>
                    <td className="px-4 py-2 text-sm text-gray-500">
                      {seg.rampRate}°F/hr
                    </td>
                    <td className="px-4 py-2 text-sm text-gray-500">
                      {seg.targetTemp}°F
                    </td>
                    <td className="px-4 py-2 text-sm text-gray-500">
                      {seg.holdMinutes > 0 ? `${seg.holdMinutes}m` : '--'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Export button */}
      <div className="flex justify-center">
        <a
          href={api.exportFiring(id!, 'csv')}
          className="inline-flex items-center gap-2 px-4 py-2 bg-kiln-600 text-white rounded-lg hover:bg-kiln-700 transition-colors"
          download
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          Export CSV
        </a>
      </div>
    </div>
  );
}

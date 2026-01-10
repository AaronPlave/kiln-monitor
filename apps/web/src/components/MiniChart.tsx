import { useMemo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { format } from 'date-fns';

interface DataPoint {
  timestamp: string;
  t1: number | null;
  t2: number | null;
  t3: number | null;
  avg: number | null;
  setPoint: number | null;
}

interface MiniChartProps {
  data: DataPoint[];
  minutes?: number;
}

export function MiniChart({ data, minutes = 15 }: MiniChartProps) {
  const chartData = useMemo(() => {
    if (data.length === 0) return [];

    // Get the last N minutes of data
    const cutoffTime = new Date();
    cutoffTime.setMinutes(cutoffTime.getMinutes() - minutes);

    const recentData = data.filter(
      (point) => new Date(point.timestamp) >= cutoffTime
    );

    // Format for display
    return recentData.map((point) => ({
      ...point,
      time: format(new Date(point.timestamp), 'h:mm'),
    }));
  }, [data, minutes]);

  if (chartData.length === 0) {
    return (
      <div className="bg-white rounded-lg shadow p-4">
        <p className="text-sm text-gray-500 text-center">No recent data</p>
      </div>
    );
  }

  // Calculate Y axis domain
  const temps = chartData.flatMap((d) => [d.t1, d.t2, d.t3, d.setPoint].filter((t) => t !== null) as number[]);
  const minTemp = Math.floor(Math.min(...temps) / 50) * 50;
  const maxTemp = Math.ceil(Math.max(...temps) / 50) * 50;

  return (
    <div className="bg-white rounded-lg shadow p-4">
      <h3 className="text-sm font-semibold text-gray-900 mb-2">Last {minutes} Minutes</h3>
      <div className="h-32">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            <XAxis
              dataKey="time"
              stroke="#9ca3af"
              fontSize={10}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              stroke="#9ca3af"
              fontSize={10}
              tickLine={false}
              axisLine={false}
              domain={[minTemp, maxTemp]}
              width={35}
              tickFormatter={(value) => `${value}°`}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const d = payload[0].payload;
                  return (
                    <div className="bg-white shadow-lg rounded p-2 border text-xs">
                      <p className="font-medium">{format(new Date(d.timestamp), 'h:mm a')}</p>
                      <p className="text-blue-600">Z1: {d.t1}°</p>
                      <p className="text-green-600">Z2: {d.t2}°</p>
                      <p className="text-purple-600">Z3: {d.t3}°</p>
                      {d.setPoint && <p className="text-orange-600">Target: {d.setPoint}°</p>}
                    </div>
                  );
                }
                return null;
              }}
            />
            <Line
              type="linear"
              dataKey="t1"
              stroke="#3b82f6"
              strokeWidth={1.5}
              dot={false}
            />
            <Line
              type="linear"
              dataKey="t2"
              stroke="#10b981"
              strokeWidth={1.5}
              dot={false}
            />
            <Line
              type="linear"
              dataKey="t3"
              stroke="#8b5cf6"
              strokeWidth={1.5}
              dot={false}
            />
            <Line
              type="stepAfter"
              dataKey="setPoint"
              stroke="#f97316"
              strokeWidth={1}
              strokeDasharray="3 3"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

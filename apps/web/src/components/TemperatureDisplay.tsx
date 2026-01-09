interface TemperatureDisplayProps {
  t1: number;
  t2: number;
  t3: number;
  setPoint: number | null;
}

export function TemperatureDisplay({ t1, t2, t3, setPoint }: TemperatureDisplayProps) {
  const avgTemp = Math.round((t1 + t2 + t3) / 3);
  const tempColor = getTempColor(avgTemp);

  return (
    <div className="bg-white rounded-lg shadow overflow-hidden">
      {/* Main temperature display */}
      <div className={`${tempColor} p-6 text-white`}>
        <p className="text-sm opacity-80">Current Temperature</p>
        <p className="text-5xl font-bold">{avgTemp}°F</p>
        {setPoint && (
          <p className="text-sm opacity-80 mt-1">Target: {setPoint}°F</p>
        )}
      </div>

      {/* Zone temps */}
      <div className="grid grid-cols-3 divide-x divide-gray-100">
        <ZoneTemp zone={1} temp={t1} />
        <ZoneTemp zone={2} temp={t2} />
        <ZoneTemp zone={3} temp={t3} />
      </div>
    </div>
  );
}

function ZoneTemp({ zone, temp }: { zone: number; temp: number }) {
  return (
    <div className="p-3 text-center">
      <p className="text-xs text-gray-500">Zone {zone}</p>
      <p className="text-lg font-semibold text-gray-700">{temp}°F</p>
    </div>
  );
}

function getTempColor(temp: number): string {
  if (temp < 200) return 'bg-kiln-600';
  if (temp < 500) return 'bg-blue-500';
  if (temp < 1000) return 'bg-yellow-500';
  if (temp < 1500) return 'bg-orange-500';
  return 'bg-red-500';
}

interface StatusCardProps {
  label: string;
  value: string;
  subtext?: string;
}

export function StatusCard({ label, value, subtext }: StatusCardProps) {
  return (
    <div className="bg-white rounded-lg shadow p-4">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      {subtext && <p className="text-xs text-gray-400">{subtext}</p>}
    </div>
  );
}

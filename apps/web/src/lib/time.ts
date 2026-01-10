import { format, addMinutes, addHours } from 'date-fns';

/**
 * Parse time string like "12:37" or "15h 42m" to total minutes
 */
export function parseTimeToMinutes(time: string | null): number | null {
  if (!time) return null;

  // Handle "15h 42m" format
  const hhmm = time.match(/(\d+)h\s*(\d+)m/);
  if (hhmm) {
    return parseInt(hhmm[1]) * 60 + parseInt(hhmm[2]);
  }

  // Handle "12:37" format (hours:minutes)
  const colon = time.match(/^(\d+):(\d+)$/);
  if (colon) {
    return parseInt(colon[1]) * 60 + parseInt(colon[2]);
  }

  return null;
}

/**
 * Format minutes to human readable string like "12h 37m"
 */
export function formatDuration(minutes: number | null): string {
  if (minutes === null) return '--';

  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;

  if (hours === 0) {
    return `${mins}m`;
  }
  return `${hours}h ${mins}m`;
}

/**
 * Format minutes to "H:MM" string format (e.g., 732 -> "12:12")
 * This format is parseable by parseTimeToMinutes
 */
export function minutesToTimeString(minutes: number | null): string | null {
  if (minutes === null) return null;

  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours}:${mins.toString().padStart(2, '0')}`;
}

/**
 * Format time string (like "12:37") to human readable
 */
export function formatTimeString(time: string | null): string {
  const minutes = parseTimeToMinutes(time);
  return formatDuration(minutes);
}

/**
 * Calculate estimated completion time from ETR
 */
export function getEstimatedCompletion(etr: string | null): {
  time: string;
  date: string;
  full: string;
} | null {
  const minutes = parseTimeToMinutes(etr);
  if (minutes === null) return null;

  const now = new Date();
  const completionTime = addMinutes(now, minutes);

  const isToday = completionTime.toDateString() === now.toDateString();
  const isTomorrow = completionTime.toDateString() === addHours(now, 24).toDateString();

  let dateStr: string;
  if (isToday) {
    dateStr = 'Today';
  } else if (isTomorrow) {
    dateStr = 'Tomorrow';
  } else {
    dateStr = format(completionTime, 'EEE, MMM d');
  }

  const timeStr = format(completionTime, 'h:mm a');

  return {
    time: timeStr,
    date: dateStr,
    full: `${dateStr} at ${timeStr}`,
  };
}

/**
 * Calculate firing progress percentage
 */
export function calculateProgress(
  elapsedTime: string | null,
  etr: string | null
): number {
  const elapsed = parseTimeToMinutes(elapsedTime);
  const remaining = parseTimeToMinutes(etr);

  if (elapsed === null || remaining === null) return 0;

  const total = elapsed + remaining;
  if (total === 0) return 0;

  return Math.round((elapsed / total) * 100);
}

/**
 * Calculate schedule deviation based on temperature difference and ramp rate
 * Returns positive number if ahead, negative if behind
 */
export function calculateScheduleDeviation(
  actualTemp: number,
  expectedTemp: number,
  rampRate: number | null // °F/hour
): number | null {
  if (rampRate === null || rampRate === 0) return null;

  const tempDiff = actualTemp - expectedTemp;
  // Convert temp difference to minutes based on ramp rate
  // If ramp rate is 100°F/hr and we're 50°F ahead, we're 30 minutes ahead
  const minutesDeviation = (tempDiff / rampRate) * 60;

  return Math.round(minutesDeviation);
}

/**
 * Format schedule deviation for display
 */
export function formatScheduleDeviation(minutes: number | null): {
  text: string;
  status: 'ahead' | 'behind' | 'on-track';
} | null {
  if (minutes === null) return null;

  const absMinutes = Math.abs(minutes);

  // Consider within 5 minutes as "on track"
  if (absMinutes < 5) {
    return { text: 'On track', status: 'on-track' };
  }

  const formatted = formatDuration(absMinutes);

  if (minutes > 0) {
    return { text: `${formatted} ahead`, status: 'ahead' };
  } else {
    return { text: `${formatted} behind`, status: 'behind' };
  }
}

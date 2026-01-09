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

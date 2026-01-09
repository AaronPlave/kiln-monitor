/**
 * Browser notifications utility for kiln status updates
 */

export type NotificationPermission = 'granted' | 'denied' | 'default';

export function getNotificationPermission(): NotificationPermission {
  if (!('Notification' in window)) {
    return 'denied';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!('Notification' in window)) {
    return 'denied';
  }

  if (Notification.permission === 'granted') {
    return 'granted';
  }

  if (Notification.permission === 'denied') {
    return 'denied';
  }

  const permission = await Notification.requestPermission();
  return permission;
}

export function sendNotification(
  title: string,
  options?: NotificationOptions
): Notification | null {
  if (!('Notification' in window) || Notification.permission !== 'granted') {
    return null;
  }

  return new Notification(title, {
    icon: '/kiln-icon.png',
    badge: '/kiln-icon.png',
    ...options,
  });
}

export function notifyFiringComplete(programName: string): Notification | null {
  return sendNotification('Firing Complete!', {
    body: `${programName || 'Your firing'} has finished.`,
    tag: 'firing-complete',
    requireInteraction: true,
  });
}

export function notifyFiringError(programName: string, error: string): Notification | null {
  return sendNotification('Kiln Error!', {
    body: `${programName || 'Firing'}: ${error}`,
    tag: 'firing-error',
    requireInteraction: true,
  });
}

export function notifyFiringMilestone(
  programName: string,
  milestone: string
): Notification | null {
  return sendNotification('Firing Update', {
    body: `${programName || 'Firing'}: ${milestone}`,
    tag: 'firing-milestone',
  });
}

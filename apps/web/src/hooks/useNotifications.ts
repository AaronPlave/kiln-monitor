import { useState, useEffect, useCallback, useRef } from 'react';
import {
  getNotificationPermission,
  requestNotificationPermission,
  notifyFiringComplete,
  notifyFiringError,
  type NotificationPermission,
} from '../lib/notifications';
import type { KilnStatusResponse } from '@kiln-monitor/shared';

const NOTIFICATIONS_ENABLED_KEY = 'kiln-notifications-enabled';

interface UseNotificationsResult {
  permission: NotificationPermission;
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  requestPermission: () => Promise<void>;
}

export function useNotifications(): UseNotificationsResult {
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [enabled, setEnabledState] = useState<boolean>(() => {
    const stored = localStorage.getItem(NOTIFICATIONS_ENABLED_KEY);
    return stored === 'true';
  });

  useEffect(() => {
    setPermission(getNotificationPermission());
  }, []);

  const setEnabled = useCallback((value: boolean) => {
    setEnabledState(value);
    localStorage.setItem(NOTIFICATIONS_ENABLED_KEY, String(value));
  }, []);

  const requestPermission = useCallback(async () => {
    const result = await requestNotificationPermission();
    setPermission(result);
    if (result === 'granted') {
      setEnabled(true);
    }
  }, [setEnabled]);

  return { permission, enabled, setEnabled, requestPermission };
}

export function useStatusNotifications(
  status: KilnStatusResponse | null,
  enabled: boolean
): void {
  const prevStatusRef = useRef<KilnStatusResponse | null>(null);

  useEffect(() => {
    if (!enabled || !status) return;

    const prevStatus = prevStatusRef.current;
    prevStatusRef.current = status;

    if (!prevStatus) return;

    const prevMode = prevStatus.status.mode;
    const currMode = status.status.mode;
    const programName = status.status.program || 'Firing';

    // Notify when firing completes
    if (prevMode === 'Firing' && currMode === 'Complete') {
      notifyFiringComplete(programName);
    }

    // Notify on error
    if (currMode === 'Error' && status.status.error && prevStatus.status.error !== status.status.error) {
      notifyFiringError(programName, status.status.error);
    }
  }, [status, enabled]);
}

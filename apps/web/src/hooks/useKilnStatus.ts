import { useState, useEffect, useCallback } from 'react';
import { api } from '../lib/api';
import type { KilnStatusResponse } from '@kiln-monitor/shared';

interface UseKilnStatusResult {
  status: KilnStatusResponse | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useKilnStatus(pollInterval = 30000): UseKilnStatusResult {
  const [status, setStatus] = useState<KilnStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const data = await api.getStatus();
      setStatus(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch status');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();

    // Poll for updates if kiln is firing
    const interval = setInterval(() => {
      if (status?.status.mode === 'Firing') {
        refresh();
      }
    }, pollInterval);

    return () => clearInterval(interval);
  }, [refresh, pollInterval, status?.status.mode]);

  return { status, loading, error, refresh };
}

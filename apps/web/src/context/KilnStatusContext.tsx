import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { api } from '../lib/api';
import type { KilnStatusResponse } from '@kiln-monitor/shared';

interface KilnStatusContextValue {
  status: KilnStatusResponse | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  lastFetchTime: Date | null;
  isConnected: boolean;
}

const KilnStatusContext = createContext<KilnStatusContextValue | null>(null);

// Consider "offline" if no successful fetch in the last 2 minutes
const OFFLINE_THRESHOLD_MS = 2 * 60 * 1000;

export function KilnStatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<KilnStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastFetchTime, setLastFetchTime] = useState<Date | null>(null);
  const [isConnected, setIsConnected] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const data = await api.getStatus();
      setStatus(data);
      setLastFetchTime(new Date());
      setIsConnected(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch status');
      // Don't immediately mark as offline on single failure
    } finally {
      setLoading(false);
    }
  }, []);

  // Check connection status periodically
  useEffect(() => {
    const checkConnection = () => {
      if (lastFetchTime) {
        const timeSinceLastFetch = Date.now() - lastFetchTime.getTime();
        setIsConnected(timeSinceLastFetch < OFFLINE_THRESHOLD_MS);
      }
    };

    const interval = setInterval(checkConnection, 10000);
    return () => clearInterval(interval);
  }, [lastFetchTime]);

  // Initial fetch and polling
  useEffect(() => {
    refresh();

    // Poll every 30 seconds when firing, every 60 seconds otherwise
    const pollInterval = status?.status.mode === 'Firing' ? 30000 : 60000;
    const interval = setInterval(refresh, pollInterval);

    return () => clearInterval(interval);
  }, [refresh, status?.status.mode]);

  return (
    <KilnStatusContext.Provider value={{ status, loading, error, refresh, lastFetchTime, isConnected }}>
      {children}
    </KilnStatusContext.Provider>
  );
}

export function useKilnStatusContext() {
  const context = useContext(KilnStatusContext);
  if (!context) {
    throw new Error('useKilnStatusContext must be used within a KilnStatusProvider');
  }
  return context;
}

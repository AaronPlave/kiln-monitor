/**
 * API client for communicating with the Cloudflare Worker
 */

import type {
  KilnStatusResponse,
  FiringListResponse,
  FiringDetailResponse,
  CreateNoteRequest,
  UpdateNoteRequest,
  NoteResponse,
} from '@kiln-monitor/shared';

// Always use production API (has the real data)
const API_BASE = 'https://kiln-monitor-worker.aplave.workers.dev/api';

async function fetchApi<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(error.error || `API error: ${response.status}`);
  }

  return response.json();
}

export const api = {
  // Kiln status
  getStatus: () => fetchApi<KilnStatusResponse>('/kiln/status'),

  getDiagnostics: () => fetchApi<{
    lastUpdated: string;
    amperage: { zone1: number; zone2: number; zone3: number };
    voltage: { noLoad: number; fullLoad: number; zone1: number; zone2: number; zone3: number; supply: number };
    boardTemperature: number;
    lastError: number | null;
  }>('/kiln/diagnostics'),

  // Firings
  getFirings: (page = 1, pageSize = 20) =>
    fetchApi<FiringListResponse>(`/firings?page=${page}&pageSize=${pageSize}`),

  getFiring: (id: string) => fetchApi<FiringDetailResponse>(`/firings/${id}`),

  getChartData: (id: string) =>
    fetchApi<{
      session: {
        id: string;
        programName: string;
        startedAt: string;
        endedAt: string | null;
        startingTemp: number | null;  // Actual starting temp from Bartlett API
      };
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
    }>(`/firings/${id}/chart`),

  updateNotes: (id: string, notes: string) =>
    fetchApi<{ success: boolean }>(`/firings/${id}/notes`, {
      method: 'PUT',
      body: JSON.stringify({ notes }),
    }),

  exportFiring: (id: string, format: 'csv' | 'json' = 'csv') =>
    `${API_BASE}/firings/${id}/export?format=${format}`,

  // Notes
  getNotes: (firingId: string) =>
    fetchApi<NoteResponse[]>(`/firings/${firingId}/notes`),

  createNote: (firingId: string, data: CreateNoteRequest) =>
    fetchApi<NoteResponse>(`/firings/${firingId}/notes`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateNote: (firingId: string, noteId: number, data: UpdateNoteRequest) =>
    fetchApi<NoteResponse>(`/firings/${firingId}/notes/${noteId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteNote: (firingId: string, noteId: number) =>
    fetchApi<{ success: boolean }>(`/firings/${firingId}/notes/${noteId}`, {
      method: 'DELETE',
    }),
};

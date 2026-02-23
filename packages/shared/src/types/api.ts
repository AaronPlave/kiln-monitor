/**
 * API response types for our Cloudflare Worker endpoints
 */

import type { FiringSession, Kiln, TemperatureLog, ProgramSegment } from './database';

// ============ Kiln Status ============

export interface KilnStatusResponse {
  kiln: {
    id: string;
    name: string;
    serialNumber: string;
  };
  status: {
    mode: 'Firing' | 'Idle' | 'Complete' | 'Error';
    temperatures: {
      t1: number;
      t2: number;
      t3: number;
      average: number;
    };
    setPoint: number | null;
    segment: string | null;
    program: string | null;
    firingTime: string | null;
    holdRemaining: string | null;
    estimatedTimeRemaining: string | null;
    error: string | null;
  };
  activeSessionId: string | null;
  activeSessionStatus: 'firing' | 'cooling' | 'complete' | 'error' | null;
  updatedAt: string;
}

// ============ Firing Sessions ============

export interface FiringSessionWithStats extends FiringSession {
  dataPointCount: number;
  duration: string | null;        // Total duration (start to cooled or end)
  firingDuration: string | null;  // Time spent firing (start to end)
  coolingDuration: string | null; // Time spent cooling (end to cooled)
  noteCount: number;              // Number of notes for this firing
}

export interface FiringListResponse {
  sessions: FiringSessionWithStats[];
  total: number;
  page: number;
  pageSize: number;
}

export interface FiringDetailResponse {
  session: FiringSession;
  segments: ProgramSegment[];
  dataPoints: TemperatureLog[];
  stats: {
    maxTemp: number;
    avgRampRate: number;
    totalDataPoints: number;
  };
}

// ============ Charts ============

export interface ChartDataPoint {
  timestamp: string;
  t1: number | null;
  t2: number | null;
  t3: number | null;
  avg: number | null;
  setPoint: number | null;
}

export interface FiringChartData {
  actual: ChartDataPoint[];
  expected: Array<{
    timestamp: string;
    temp: number;
  }>;
  segments: Array<{
    num: number;
    startTime: string;
    endTime: string;
    targetTemp: number;
    rampRate: number;
    holdMinutes: number;
  }>;
}

// ============ Export ============

export interface ExportOptions {
  format: 'csv' | 'json';
  includeExpected?: boolean;
  timezone?: string;
}

// ============ Notes ============

export interface CreateNoteRequest {
  timestamp: string;
  content: string;
}

export interface UpdateNoteRequest {
  content: string;
}

export interface NoteResponse {
  id: number;
  timestamp: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

// ============ API Errors ============

export interface ApiError {
  error: string;
  message: string;
  status: number;
}

// ============ Generic Response Wrapper ============

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Database model types for Cloudflare D1
 */

export interface Kiln {
  id: string;              // externalId from Bartlett
  serial_number: string;
  mac_address: string | null;
  name: string | null;
  num_zones: number;
  temp_scale: 'F' | 'C';
  created_at: string;
}

export interface FiringSession {
  id: string;
  kiln_id: string;
  program_name: string | null;
  program_type: string | null;  // "Bisc", "Glaze", etc.
  cone: string | null;
  started_at: string;
  ended_at: string | null;
  status: 'firing' | 'complete' | 'error';
  max_temp_reached: number | null;
  notes: string | null;
}

export interface TemperatureLog {
  id: number;
  session_id: string;
  timestamp: string;
  t1: number | null;
  t2: number | null;
  t3: number | null;
  set_point: number | null;
  segment: string | null;
  firing_time: string | null;
  hold_remaining: string | null;
  etr: string | null;
  mode: string | null;
  error_text: string | null;
}

export interface ProgramSegment {
  id: number;
  session_id: string;
  segment_num: number;
  target_temp: number | null;
  ramp_rate: number | null;
  hold_hours: number;
  hold_minutes: number;
}

// Insert types (without auto-generated fields)
export type KilnInsert = Omit<Kiln, 'created_at'>;
export type FiringSessionInsert = Omit<FiringSession, 'id'> & { id?: string };
export type TemperatureLogInsert = Omit<TemperatureLog, 'id'>;
export type ProgramSegmentInsert = Omit<ProgramSegment, 'id'>;

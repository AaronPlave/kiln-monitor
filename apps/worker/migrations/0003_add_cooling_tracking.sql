-- Add cooling tracking columns to firing_sessions
ALTER TABLE firing_sessions ADD COLUMN cooled_at TEXT;
ALTER TABLE firing_sessions ADD COLUMN cooling_threshold_count INTEGER DEFAULT 0;

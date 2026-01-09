-- Kiln Monitor Database Schema
-- Initial migration

-- Kiln registry (supports multiple kilns for future)
CREATE TABLE IF NOT EXISTS kilns (
  id TEXT PRIMARY KEY,
  serial_number TEXT NOT NULL,
  mac_address TEXT,
  name TEXT,
  num_zones INTEGER DEFAULT 3,
  temp_scale TEXT DEFAULT 'F',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Individual firing sessions
CREATE TABLE IF NOT EXISTS firing_sessions (
  id TEXT PRIMARY KEY,
  kiln_id TEXT NOT NULL,
  program_name TEXT,
  program_type TEXT,
  cone TEXT,
  started_at DATETIME NOT NULL,
  ended_at DATETIME,
  status TEXT DEFAULT 'firing',
  max_temp_reached INTEGER,
  notes TEXT,
  FOREIGN KEY (kiln_id) REFERENCES kilns(id)
);

-- Temperature data points (logged every minute by CRON)
CREATE TABLE IF NOT EXISTS temperature_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  timestamp DATETIME NOT NULL,
  t1 REAL,
  t2 REAL,
  t3 REAL,
  set_point REAL,
  segment TEXT,
  firing_time TEXT,
  hold_remaining TEXT,
  etr TEXT,
  mode TEXT,
  error_text TEXT,
  FOREIGN KEY (session_id) REFERENCES firing_sessions(id)
);

-- Program segments (stored once per firing for reference)
CREATE TABLE IF NOT EXISTS program_segments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  segment_num INTEGER NOT NULL,
  target_temp INTEGER,
  ramp_rate INTEGER,
  hold_hours INTEGER DEFAULT 0,
  hold_minutes INTEGER DEFAULT 0,
  FOREIGN KEY (session_id) REFERENCES firing_sessions(id)
);

-- Indexes for efficient queries
CREATE INDEX IF NOT EXISTS idx_temp_logs_session_time ON temperature_logs(session_id, timestamp);
CREATE INDEX IF NOT EXISTS idx_sessions_kiln_started ON firing_sessions(kiln_id, started_at);
CREATE INDEX IF NOT EXISTS idx_sessions_status ON firing_sessions(status);

-- Add firing notes table for user annotations tied to specific times during firings

CREATE TABLE IF NOT EXISTS firing_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES firing_sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notes_session ON firing_notes(session_id);
CREATE INDEX IF NOT EXISTS idx_notes_timestamp ON firing_notes(session_id, timestamp);

/**
 * Database helper functions for Cloudflare D1
 */

import type {
  Kiln,
  FiringSession,
  TemperatureLog,
  ProgramSegment,
  FiringNote,
  KilnInsert,
  FiringSessionInsert,
  TemperatureLogInsert,
  ProgramSegmentInsert,
  FiringNoteInsert,
} from '@kiln-monitor/shared';

export class Database {
  constructor(private db: D1Database) {}

  // ============ Kilns ============

  async getKiln(id: string): Promise<Kiln | null> {
    return this.db
      .prepare('SELECT * FROM kilns WHERE id = ?')
      .bind(id)
      .first<Kiln>();
  }

  async getAllKilns(): Promise<Kiln[]> {
    const result = await this.db
      .prepare('SELECT * FROM kilns ORDER BY created_at DESC')
      .all<Kiln>();
    return result.results;
  }

  async upsertKiln(kiln: KilnInsert): Promise<void> {
    await this.db
      .prepare(`
        INSERT INTO kilns (id, serial_number, mac_address, name, num_zones, temp_scale)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          serial_number = excluded.serial_number,
          mac_address = excluded.mac_address,
          name = excluded.name,
          num_zones = excluded.num_zones,
          temp_scale = excluded.temp_scale
      `)
      .bind(
        kiln.id,
        kiln.serial_number,
        kiln.mac_address,
        kiln.name,
        kiln.num_zones,
        kiln.temp_scale
      )
      .run();
  }

  // ============ Firing Sessions ============

  async getActiveFiringSession(kilnId: string): Promise<FiringSession | null> {
    // Get session that is either firing or cooling (still being tracked)
    return this.db
      .prepare(`
        SELECT * FROM firing_sessions
        WHERE kiln_id = ? AND status IN ('firing', 'cooling')
        ORDER BY started_at DESC
        LIMIT 1
      `)
      .bind(kilnId)
      .first<FiringSession>();
  }

  async getFiringSession(id: string): Promise<FiringSession | null> {
    return this.db
      .prepare('SELECT * FROM firing_sessions WHERE id = ?')
      .bind(id)
      .first<FiringSession>();
  }

  async getFiringSessions(
    kilnId?: string,
    limit = 50,
    offset = 0
  ): Promise<{ sessions: FiringSession[]; total: number }> {
    const whereClause = kilnId ? 'WHERE kiln_id = ?' : '';
    const bindings = kilnId ? [kilnId] : [];

    const countResult = await this.db
      .prepare(`SELECT COUNT(*) as count FROM firing_sessions ${whereClause}`)
      .bind(...bindings)
      .first<{ count: number }>();

    const result = await this.db
      .prepare(`
        SELECT * FROM firing_sessions
        ${whereClause}
        ORDER BY started_at DESC
        LIMIT ? OFFSET ?
      `)
      .bind(...bindings, limit, offset)
      .all<FiringSession>();

    return {
      sessions: result.results,
      total: countResult?.count ?? 0,
    };
  }

  async createFiringSession(session: FiringSessionInsert): Promise<string> {
    const id = session.id ?? crypto.randomUUID();
    await this.db
      .prepare(`
        INSERT INTO firing_sessions
        (id, kiln_id, program_name, program_type, cone, started_at, status, actual_start_time, starting_temp_z1, starting_temp_z2, starting_temp_z3)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        id,
        session.kiln_id,
        session.program_name,
        session.program_type,
        session.cone,
        session.started_at,
        session.status,
        session.actual_start_time ?? null,
        session.starting_temp_z1 ?? null,
        session.starting_temp_z2 ?? null,
        session.starting_temp_z3 ?? null
      )
      .run();
    return id;
  }

  async updateFiringSession(
    id: string,
    updates: Partial<FiringSession>
  ): Promise<void> {
    const setClause: string[] = [];
    const values: (string | number | null)[] = [];

    if (updates.ended_at !== undefined) {
      setClause.push('ended_at = ?');
      values.push(updates.ended_at);
    }
    if (updates.status !== undefined) {
      setClause.push('status = ?');
      values.push(updates.status);
    }
    if (updates.max_temp_reached !== undefined) {
      setClause.push('max_temp_reached = ?');
      values.push(updates.max_temp_reached);
    }
    if (updates.notes !== undefined) {
      setClause.push('notes = ?');
      values.push(updates.notes);
    }
    if (updates.actual_start_time !== undefined) {
      setClause.push('actual_start_time = ?');
      values.push(updates.actual_start_time);
    }
    if (updates.starting_temp_z1 !== undefined) {
      setClause.push('starting_temp_z1 = ?');
      values.push(updates.starting_temp_z1);
    }
    if (updates.starting_temp_z2 !== undefined) {
      setClause.push('starting_temp_z2 = ?');
      values.push(updates.starting_temp_z2);
    }
    if (updates.starting_temp_z3 !== undefined) {
      setClause.push('starting_temp_z3 = ?');
      values.push(updates.starting_temp_z3);
    }
    if (updates.cooled_at !== undefined) {
      setClause.push('cooled_at = ?');
      values.push(updates.cooled_at);
    }
    if (updates.cooling_threshold_count !== undefined) {
      setClause.push('cooling_threshold_count = ?');
      values.push(updates.cooling_threshold_count);
    }

    if (setClause.length === 0) return;

    values.push(id);
    await this.db
      .prepare(`UPDATE firing_sessions SET ${setClause.join(', ')} WHERE id = ?`)
      .bind(...values)
      .run();
  }

  // ============ Temperature Logs ============

  async addTemperatureLog(log: TemperatureLogInsert): Promise<void> {
    await this.db
      .prepare(`
        INSERT INTO temperature_logs
        (session_id, timestamp, t1, t2, t3, set_point, segment, firing_time, hold_remaining, etr, mode, error_text)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        log.session_id,
        log.timestamp,
        log.t1,
        log.t2,
        log.t3,
        log.set_point,
        log.segment,
        log.firing_time,
        log.hold_remaining,
        log.etr,
        log.mode,
        log.error_text
      )
      .run();
  }

  async getTemperatureLogs(
    sessionId: string,
    limit?: number
  ): Promise<TemperatureLog[]> {
    const limitClause = limit ? `LIMIT ${limit}` : '';
    const result = await this.db
      .prepare(`
        SELECT * FROM temperature_logs
        WHERE session_id = ?
        ORDER BY timestamp ASC
        ${limitClause}
      `)
      .bind(sessionId)
      .all<TemperatureLog>();
    return result.results;
  }

  async getLatestTemperatureLog(sessionId: string): Promise<TemperatureLog | null> {
    return this.db
      .prepare(`
        SELECT * FROM temperature_logs
        WHERE session_id = ?
        ORDER BY timestamp DESC
        LIMIT 1
      `)
      .bind(sessionId)
      .first<TemperatureLog>();
  }

  // ============ Program Segments ============

  async addProgramSegments(segments: ProgramSegmentInsert[]): Promise<void> {
    const stmt = this.db.prepare(`
      INSERT INTO program_segments
      (session_id, segment_num, target_temp, ramp_rate, hold_hours, hold_minutes)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    await this.db.batch(
      segments.map((seg) =>
        stmt.bind(
          seg.session_id,
          seg.segment_num,
          seg.target_temp,
          seg.ramp_rate,
          seg.hold_hours,
          seg.hold_minutes
        )
      )
    );
  }

  async getProgramSegments(sessionId: string): Promise<ProgramSegment[]> {
    const result = await this.db
      .prepare(`
        SELECT * FROM program_segments
        WHERE session_id = ?
        ORDER BY segment_num ASC
      `)
      .bind(sessionId)
      .all<ProgramSegment>();
    return result.results;
  }

  // ============ Firing Notes ============

  async getNotes(sessionId: string): Promise<FiringNote[]> {
    const result = await this.db
      .prepare(`
        SELECT * FROM firing_notes
        WHERE session_id = ?
        ORDER BY timestamp ASC
      `)
      .bind(sessionId)
      .all<FiringNote>();
    return result.results;
  }

  async getNote(id: number): Promise<FiringNote | null> {
    return this.db
      .prepare('SELECT * FROM firing_notes WHERE id = ?')
      .bind(id)
      .first<FiringNote>();
  }

  async createNote(note: FiringNoteInsert): Promise<number> {
    const result = await this.db
      .prepare(`
        INSERT INTO firing_notes (session_id, timestamp, content)
        VALUES (?, ?, ?)
      `)
      .bind(note.session_id, note.timestamp, note.content)
      .run();
    return result.meta.last_row_id;
  }

  async updateNote(id: number, content: string): Promise<void> {
    await this.db
      .prepare(`
        UPDATE firing_notes
        SET content = ?, updated_at = datetime('now')
        WHERE id = ?
      `)
      .bind(content, id)
      .run();
  }

  async deleteNote(id: number): Promise<void> {
    await this.db
      .prepare('DELETE FROM firing_notes WHERE id = ?')
      .bind(id)
      .run();
  }

  async getNoteCount(sessionId: string): Promise<number> {
    const result = await this.db
      .prepare('SELECT COUNT(*) as count FROM firing_notes WHERE session_id = ?')
      .bind(sessionId)
      .first<{ count: number }>();
    return result?.count ?? 0;
  }
}

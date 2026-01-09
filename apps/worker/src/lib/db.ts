/**
 * Database helper functions for Cloudflare D1
 */

import type {
  Kiln,
  FiringSession,
  TemperatureLog,
  ProgramSegment,
  KilnInsert,
  FiringSessionInsert,
  TemperatureLogInsert,
  ProgramSegmentInsert,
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
    return this.db
      .prepare(`
        SELECT * FROM firing_sessions
        WHERE kiln_id = ? AND status = 'firing'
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
        (id, kiln_id, program_name, program_type, cone, started_at, status)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        id,
        session.kiln_id,
        session.program_name,
        session.program_type,
        session.cone,
        session.started_at,
        session.status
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
}

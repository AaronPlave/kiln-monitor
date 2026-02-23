/**
 * Firing logs API routes
 */

import { Hono } from 'hono';
import type { Env } from '../index';
import { Database } from '../lib/db';
import type { FiringListResponse, FiringDetailResponse, ChartDataPoint, CreateNoteRequest, UpdateNoteRequest, NoteResponse } from '@kiln-monitor/shared';

export const firingRoutes = new Hono<{ Bindings: Env }>();

/**
 * GET /api/firings
 * List all firing sessions
 */
firingRoutes.get('/', async (c) => {
  try {
    const db = new Database(c.env.DB);

    const page = parseInt(c.req.query('page') ?? '1');
    const pageSize = parseInt(c.req.query('pageSize') ?? '20');
    const kilnId = c.req.query('kilnId');

    const offset = (page - 1) * pageSize;
    const { sessions, total } = await db.getFiringSessions(kilnId, pageSize, offset);

    // Add data point counts, note counts, and duration calculations
    const sessionsWithStats = await Promise.all(
      sessions.map(async (session) => {
        const logs = await db.getTemperatureLogs(session.id);
        const noteCount = await db.getNoteCount(session.id);

        // Calculate firing duration (started_at to ended_at)
        const firingDuration = session.ended_at
          ? formatDuration(
              new Date(session.ended_at).getTime() - new Date(session.started_at).getTime()
            )
          : null;

        // Calculate cooling duration (ended_at to cooled_at, or ended_at to now if still cooling)
        let coolingDuration: string | null = null;
        if (session.cooled_at && session.ended_at) {
          // Finished cooling - use cooled_at
          coolingDuration = formatDuration(
            new Date(session.cooled_at).getTime() - new Date(session.ended_at).getTime()
          );
        } else if (session.status === 'cooling' && session.ended_at) {
          // Currently cooling - calculate from ended_at to now
          coolingDuration = formatDuration(
            Date.now() - new Date(session.ended_at).getTime()
          );
        }

        // Total duration: cooled_at if complete, now if still cooling, ended_at otherwise
        let duration: string | null = null;
        if (session.cooled_at) {
          // Complete - use cooled_at
          duration = formatDuration(
            new Date(session.cooled_at).getTime() - new Date(session.started_at).getTime()
          );
        } else if (session.status === 'cooling' && session.ended_at) {
          // Still cooling - calculate from started_at to now
          duration = formatDuration(Date.now() - new Date(session.started_at).getTime());
        } else if (session.ended_at) {
          // Ended but not cooling - use ended_at
          duration = formatDuration(
            new Date(session.ended_at).getTime() - new Date(session.started_at).getTime()
          );
        }

        return {
          ...session,
          dataPointCount: logs.length,
          noteCount,
          duration,
          firingDuration,
          coolingDuration,
        };
      })
    );

    const response: FiringListResponse = {
      sessions: sessionsWithStats,
      total,
      page,
      pageSize,
    };

    return c.json(response);
  } catch (error) {
    console.error('Error fetching firings:', error);
    return c.json({ error: 'Failed to fetch firings' }, 500);
  }
});

/**
 * GET /api/firings/:id
 * Get detailed firing session with all data points
 */
firingRoutes.get('/:id', async (c) => {
  try {
    const db = new Database(c.env.DB);
    const id = c.req.param('id');

    const session = await db.getFiringSession(id);
    if (!session) {
      return c.json({ error: 'Firing session not found' }, 404);
    }

    const segments = await db.getProgramSegments(id);
    const dataPoints = await db.getTemperatureLogs(id);

    // Calculate stats
    let maxTemp = 0;
    dataPoints.forEach((dp) => {
      const temps = [dp.t1, dp.t2, dp.t3].filter((t): t is number => t !== null);
      maxTemp = Math.max(maxTemp, ...temps);
    });

    // Calculate average ramp rate
    let totalRamp = 0;
    let rampCount = 0;
    for (let i = 1; i < dataPoints.length; i++) {
      const prev = dataPoints[i - 1];
      const curr = dataPoints[i];
      const prevAvg = ((prev.t1 ?? 0) + (prev.t2 ?? 0) + (prev.t3 ?? 0)) / 3;
      const currAvg = ((curr.t1 ?? 0) + (curr.t2 ?? 0) + (curr.t3 ?? 0)) / 3;
      const timeDiff =
        (new Date(curr.timestamp).getTime() - new Date(prev.timestamp).getTime()) / 3600000; // hours
      if (timeDiff > 0 && currAvg > prevAvg) {
        totalRamp += (currAvg - prevAvg) / timeDiff;
        rampCount++;
      }
    }

    const response: FiringDetailResponse = {
      session,
      segments,
      dataPoints,
      stats: {
        maxTemp,
        avgRampRate: rampCount > 0 ? Math.round(totalRamp / rampCount) : 0,
        totalDataPoints: dataPoints.length,
      },
    };

    return c.json(response);
  } catch (error) {
    console.error('Error fetching firing:', error);
    return c.json({ error: 'Failed to fetch firing' }, 500);
  }
});

/**
 * GET /api/firings/:id/chart
 * Get chart-optimized data for a firing
 */
firingRoutes.get('/:id/chart', async (c) => {
  try {
    const db = new Database(c.env.DB);
    const id = c.req.param('id');

    const session = await db.getFiringSession(id);
    if (!session) {
      return c.json({ error: 'Firing session not found' }, 404);
    }

    const dataPoints = await db.getTemperatureLogs(id);
    const segments = await db.getProgramSegments(id);

    // Use actual_start_time from Bartlett API if available, otherwise calculate from firingTime
    let actualFiringStart = session.actual_start_time || session.started_at;
    if (!session.actual_start_time) {
      // Fallback: Calculate from first data point's firingTime
      const firstFiringTime = dataPoints.length > 0 ? dataPoints[0].firing_time : null;
      if (firstFiringTime) {
        // Parse "HH:MM" or "H:MM" format
        const match = firstFiringTime.match(/^(\d+):(\d+)$/);
        if (match) {
          const elapsedMinutes = parseInt(match[1]) * 60 + parseInt(match[2]);
          const firstPointTime = new Date(dataPoints[0].timestamp);
          const calculatedStart = new Date(firstPointTime.getTime() - elapsedMinutes * 60000);
          actualFiringStart = calculatedStart.toISOString();
        }
      }
    }

    // Calculate average starting temperature
    const startingTemps = [session.starting_temp_z1, session.starting_temp_z2, session.starting_temp_z3]
      .filter((t): t is number => t !== null);
    const avgStartingTemp = startingTemps.length > 0
      ? Math.round(startingTemps.reduce((a, b) => a + b, 0) / startingTemps.length)
      : null;

    // Convert to chart format
    const chartData: ChartDataPoint[] = dataPoints.map((dp) => ({
      timestamp: dp.timestamp,
      t1: dp.t1,
      t2: dp.t2,
      t3: dp.t3,
      avg:
        dp.t1 !== null && dp.t2 !== null && dp.t3 !== null
          ? Math.round((dp.t1 + dp.t2 + dp.t3) / 3)
          : null,
      setPoint: dp.set_point,
    }));

    return c.json({
      session: {
        id: session.id,
        programName: session.program_name,
        startedAt: actualFiringStart, // Use actual start time from Bartlett API or calculated
        endedAt: session.ended_at,
        startingTemp: avgStartingTemp, // Average starting temperature from Bartlett API
      },
      data: chartData,
      segments: segments.map((seg) => ({
        num: seg.segment_num,
        targetTemp: seg.target_temp,
        rampRate: seg.ramp_rate,
        holdMinutes: (seg.hold_hours * 60) + seg.hold_minutes,
      })),
    });
  } catch (error) {
    console.error('Error fetching chart data:', error);
    return c.json({ error: 'Failed to fetch chart data' }, 500);
  }
});

/**
 * GET /api/firings/:id/export
 * Export firing data as CSV
 */
firingRoutes.get('/:id/export', async (c) => {
  try {
    const db = new Database(c.env.DB);
    const id = c.req.param('id');
    const format = c.req.query('format') ?? 'csv';

    const session = await db.getFiringSession(id);
    if (!session) {
      return c.json({ error: 'Firing session not found' }, 404);
    }

    const dataPoints = await db.getTemperatureLogs(id);

    if (format === 'json') {
      return c.json({ session, dataPoints });
    }

    // CSV format
    const headers = [
      'Timestamp',
      'Zone 1 (°F)',
      'Zone 2 (°F)',
      'Zone 3 (°F)',
      'Set Point (°F)',
      'Segment',
      'Firing Time',
      'Hold Remaining',
      'ETR',
    ];

    const rows = dataPoints.map((dp) => [
      dp.timestamp,
      dp.t1?.toString() ?? '',
      dp.t2?.toString() ?? '',
      dp.t3?.toString() ?? '',
      dp.set_point?.toString() ?? '',
      dp.segment ?? '',
      dp.firing_time ?? '',
      dp.hold_remaining ?? '',
      dp.etr ?? '',
    ]);

    const csv = [
      `# Firing: ${session.program_name ?? 'Unknown'}`,
      `# Started: ${session.started_at}`,
      `# Ended: ${session.ended_at ?? 'In Progress'}`,
      '',
      headers.join(','),
      ...rows.map((row) => row.join(',')),
    ].join('\n');

    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': `attachment; filename="firing-${id}.csv"`,
      },
    });
  } catch (error) {
    console.error('Error exporting firing:', error);
    return c.json({ error: 'Failed to export firing' }, 500);
  }
});

/**
 * PUT /api/firings/:id/notes
 * Update notes for a firing session
 */
firingRoutes.put('/:id/notes', async (c) => {
  try {
    const db = new Database(c.env.DB);
    const id = c.req.param('id');
    const { notes } = await c.req.json<{ notes: string }>();

    const session = await db.getFiringSession(id);
    if (!session) {
      return c.json({ error: 'Firing session not found' }, 404);
    }

    await db.updateFiringSession(id, { notes });

    return c.json({ success: true });
  } catch (error) {
    console.error('Error updating notes:', error);
    return c.json({ error: 'Failed to update notes' }, 500);
  }
});

/**
 * Format duration in ms to human readable string
 */
function formatDuration(ms: number): string {
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

// ============ Notes Endpoints ============

/**
 * GET /api/firings/:id/notes
 * List all notes for a firing session
 */
firingRoutes.get('/:id/notes', async (c) => {
  try {
    const db = new Database(c.env.DB);
    const id = c.req.param('id');

    const session = await db.getFiringSession(id);
    if (!session) {
      return c.json({ error: 'Firing session not found' }, 404);
    }

    const notes = await db.getNotes(id);
    const response: NoteResponse[] = notes.map((note) => ({
      id: note.id,
      timestamp: note.timestamp,
      content: note.content,
      createdAt: note.created_at,
      updatedAt: note.updated_at,
    }));

    return c.json(response);
  } catch (error) {
    console.error('Error fetching notes:', error);
    return c.json({ error: 'Failed to fetch notes' }, 500);
  }
});

/**
 * POST /api/firings/:id/notes
 * Create a new note for a firing session
 */
firingRoutes.post('/:id/notes', async (c) => {
  try {
    const db = new Database(c.env.DB);
    const sessionId = c.req.param('id');
    const body = await c.req.json<CreateNoteRequest>();

    const session = await db.getFiringSession(sessionId);
    if (!session) {
      return c.json({ error: 'Firing session not found' }, 404);
    }

    if (!body.timestamp || !body.content) {
      return c.json({ error: 'timestamp and content are required' }, 400);
    }

    const noteId = await db.createNote({
      session_id: sessionId,
      timestamp: body.timestamp,
      content: body.content,
    });

    const note = await db.getNote(noteId);
    if (!note) {
      return c.json({ error: 'Failed to create note' }, 500);
    }

    const response: NoteResponse = {
      id: note.id,
      timestamp: note.timestamp,
      content: note.content,
      createdAt: note.created_at,
      updatedAt: note.updated_at,
    };

    return c.json(response, 201);
  } catch (error) {
    console.error('Error creating note:', error);
    return c.json({ error: 'Failed to create note' }, 500);
  }
});

/**
 * PUT /api/firings/:id/notes/:noteId
 * Update a note
 */
firingRoutes.put('/:id/notes/:noteId', async (c) => {
  try {
    const db = new Database(c.env.DB);
    const sessionId = c.req.param('id');
    const noteId = parseInt(c.req.param('noteId'));
    const body = await c.req.json<UpdateNoteRequest>();

    const session = await db.getFiringSession(sessionId);
    if (!session) {
      return c.json({ error: 'Firing session not found' }, 404);
    }

    const existingNote = await db.getNote(noteId);
    if (!existingNote || existingNote.session_id !== sessionId) {
      return c.json({ error: 'Note not found' }, 404);
    }

    if (!body.content) {
      return c.json({ error: 'content is required' }, 400);
    }

    await db.updateNote(noteId, body.content);

    const note = await db.getNote(noteId);
    if (!note) {
      return c.json({ error: 'Failed to update note' }, 500);
    }

    const response: NoteResponse = {
      id: note.id,
      timestamp: note.timestamp,
      content: note.content,
      createdAt: note.created_at,
      updatedAt: note.updated_at,
    };

    return c.json(response);
  } catch (error) {
    console.error('Error updating note:', error);
    return c.json({ error: 'Failed to update note' }, 500);
  }
});

/**
 * DELETE /api/firings/:id/notes/:noteId
 * Delete a note
 */
firingRoutes.delete('/:id/notes/:noteId', async (c) => {
  try {
    const db = new Database(c.env.DB);
    const sessionId = c.req.param('id');
    const noteId = parseInt(c.req.param('noteId'));

    const session = await db.getFiringSession(sessionId);
    if (!session) {
      return c.json({ error: 'Firing session not found' }, 404);
    }

    const existingNote = await db.getNote(noteId);
    if (!existingNote || existingNote.session_id !== sessionId) {
      return c.json({ error: 'Note not found' }, 404);
    }

    await db.deleteNote(noteId);

    return c.json({ success: true });
  } catch (error) {
    console.error('Error deleting note:', error);
    return c.json({ error: 'Failed to delete note' }, 500);
  }
});

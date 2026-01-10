/**
 * Kiln status API routes
 */

import { Hono } from 'hono';
import type { Env } from '../index';
import { BartlettClient } from '../lib/bartlett';
import { Database } from '../lib/db';
import type { KilnStatusResponse } from '@kiln-monitor/shared';

export const kilnRoutes = new Hono<{ Bindings: Env }>();

/**
 * GET /api/kiln/status
 * Get current kiln status (live from Bartlett + our DB)
 */
kilnRoutes.get('/status', async (c) => {
  try {
    const client = new BartlettClient(c.env.BARTLETT_EMAIL, c.env.BARTLETT_PASSWORD);
    const db = new Database(c.env.DB);

    // Get kilns from Bartlett
    const kilnList = await client.getKilns();

    if (kilnList.length === 0) {
      return c.json({ error: 'No kilns found' }, 404);
    }

    // For now, return first kiln (single-user app)
    const kilnRef = kilnList[0];
    const [status] = await client.getStatus([kilnRef.externalId]);
    const slim = await client.getSlimStatus([kilnRef.serialNumber]);
    const slimKiln = slim.kilns[0];

    // Get active session from our DB
    const activeSession = await db.getActiveFiringSession(kilnRef.externalId);

    const response: KilnStatusResponse = {
      kiln: {
        id: kilnRef.externalId,
        name: status.name,
        serialNumber: kilnRef.serialNumber,
      },
      status: {
        mode: status.mode,
        temperatures: {
          t1: status.t1,
          t2: status.t2,
          t3: status.t3,
          average: Math.round((status.t1 + status.t2 + status.t3) / 3),
        },
        setPoint: status.setPoint,
        segment: status.segment,
        program: status.programName,
        firingTime: status.firingTime,
        holdRemaining: status.holdRemainingTime,
        estimatedTimeRemaining: slimKiln?.status?.firing?.etr ?? null,
        error: status.errorText !== 'No Errors' ? status.errorText : null,
      },
      activeSessionId: activeSession?.id ?? null,
      activeSessionStatus: activeSession?.status ?? null,
      updatedAt: status.updatedAt,
    };

    return c.json(response);
  } catch (error) {
    console.error('Error fetching kiln status:', error);
    return c.json({ error: 'Failed to fetch kiln status' }, 500);
  }
});

/**
 * GET /api/kiln/list
 * Get list of all kilns
 */
kilnRoutes.get('/list', async (c) => {
  try {
    const db = new Database(c.env.DB);
    const kilns = await db.getAllKilns();
    return c.json({ kilns });
  } catch (error) {
    console.error('Error fetching kilns:', error);
    return c.json({ error: 'Failed to fetch kilns' }, 500);
  }
});

/**
 * GET /api/kiln/diagnostics
 * Get kiln diagnostics (voltages, amperages, etc.)
 */
kilnRoutes.get('/diagnostics', async (c) => {
  try {
    const client = new BartlettClient(c.env.BARTLETT_EMAIL, c.env.BARTLETT_PASSWORD);

    const kilnList = await client.getKilns();
    if (kilnList.length === 0) {
      return c.json({ error: 'No kilns found' }, 404);
    }

    const view = await client.getFullView([kilnList[0].serialNumber]);
    const kiln = view.kilns[0];

    if (!kiln?.status?.diag) {
      return c.json({ error: 'No diagnostics available' }, 404);
    }

    const diag = kiln.status.diag;

    return c.json({
      lastUpdated: diag.date,
      amperage: {
        zone1: diag.a1,
        zone2: diag.a2,
        zone3: diag.a3,
      },
      voltage: {
        noLoad: diag.nl,
        fullLoad: diag.fl,
        zone1: diag.v1 / 100, // Convert to actual voltage
        zone2: diag.v2 / 100,
        zone3: diag.v3 / 100,
        supply: diag.vs / 100,
      },
      boardTemperature: diag.board_t,
      lastError: diag.last_err === 255 ? null : diag.last_err,
    });
  } catch (error) {
    console.error('Error fetching diagnostics:', error);
    return c.json({ error: 'Failed to fetch diagnostics' }, 500);
  }
});

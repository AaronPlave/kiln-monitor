/**
 * CRON job handler - runs every minute to poll Bartlett API and log data
 */

import type { Env } from './index';
import { BartlettClient } from './lib/bartlett';
import { Database } from './lib/db';
import type { BartlettProgramSegment } from '@kiln-monitor/shared';

export async function handleCron(env: Env): Promise<void> {
  console.log(`[CRON] Starting at ${new Date().toISOString()}`);

  try {
    const client = new BartlettClient(env.BARTLETT_EMAIL, env.BARTLETT_PASSWORD);
    const db = new Database(env.DB);

    // Get list of kilns
    const kilnList = await client.getKilns();

    if (kilnList.length === 0) {
      console.log('[CRON] No kilns found');
      return;
    }

    // Process each kiln
    for (const kilnRef of kilnList) {
      await processKiln(client, db, kilnRef.externalId, kilnRef.serialNumber);
    }

    console.log(`[CRON] Completed at ${new Date().toISOString()}`);
  } catch (error) {
    console.error('[CRON] Error:', error);
  }
}

async function processKiln(
  client: BartlettClient,
  db: Database,
  externalId: string,
  serialNumber: string
): Promise<void> {
  try {
    // Get detailed status
    const [statusResponse] = await client.getStatus([externalId]);
    const [slimResponse] = (await client.getSlimStatus([serialNumber])).kilns;

    if (!statusResponse) {
      console.log(`[CRON] No status for kiln ${externalId}`);
      return;
    }

    // Ensure kiln exists in DB
    await db.upsertKiln({
      id: externalId,
      serial_number: serialNumber,
      mac_address: slimResponse?.mac_address ?? null,
      name: statusResponse.name,
      num_zones: statusResponse.numZones,
      temp_scale: statusResponse.temperatureScale,
    });

    const mode = statusResponse.mode;
    const isFiring = mode === 'Firing';

    // Get or create firing session
    let session = await db.getActiveFiringSession(externalId);

    if (isFiring && !session) {
      // New firing started - create session
      console.log(`[CRON] New firing detected for ${externalId}`);

      const sessionId = await db.createFiringSession({
        kiln_id: externalId,
        program_name: statusResponse.programName,
        program_type: extractProgramType(statusResponse.programName),
        cone: extractCone(statusResponse.programName),
        started_at: new Date().toISOString(),
        status: 'firing',
        ended_at: null,
        max_temp_reached: null,
        notes: null,
      });

      // Store program segments
      if (statusResponse.unformattedProgramSegments?.length > 0) {
        await db.addProgramSegments(
          statusResponse.unformattedProgramSegments.map((seg: BartlettProgramSegment) => ({
            session_id: sessionId,
            segment_num: seg.num,
            target_temp: seg.t,
            ramp_rate: seg.rt,
            hold_hours: seg.hr,
            hold_minutes: seg.mn,
          }))
        );
      }

      session = await db.getFiringSession(sessionId);
    }

    if (isFiring && session) {
      // Log temperature data
      const etr = slimResponse?.status?.firing?.etr ?? null;

      await db.addTemperatureLog({
        session_id: session.id,
        timestamp: new Date().toISOString(),
        t1: statusResponse.t1,
        t2: statusResponse.t2,
        t3: statusResponse.t3,
        set_point: statusResponse.setPoint,
        segment: statusResponse.segment,
        firing_time: statusResponse.firingTime,
        hold_remaining: statusResponse.holdRemainingTime,
        etr: etr,
        mode: mode,
        error_text: statusResponse.errorText !== 'No Errors' ? statusResponse.errorText : null,
      });

      // Update max temp if needed
      const maxTemp = Math.max(statusResponse.t1, statusResponse.t2, statusResponse.t3);
      if (!session.max_temp_reached || maxTemp > session.max_temp_reached) {
        await db.updateFiringSession(session.id, { max_temp_reached: maxTemp });
      }

      console.log(`[CRON] Logged data for ${externalId}: ${statusResponse.t1}°F / ${statusResponse.t2}°F / ${statusResponse.t3}°F`);
    }

    if (!isFiring && session) {
      // Firing ended - mark session complete
      console.log(`[CRON] Firing ended for ${externalId}`);
      await db.updateFiringSession(session.id, {
        status: mode === 'Error' ? 'error' : 'complete',
        ended_at: new Date().toISOString(),
      });
    }
  } catch (error) {
    console.error(`[CRON] Error processing kiln ${externalId}:`, error);
  }
}

/**
 * Extract program type from program name (e.g., "Cone 05 Slow" -> "Bisc")
 */
function extractProgramType(programName: string): string | null {
  const lower = programName.toLowerCase();
  if (lower.includes('glaze')) return 'Glaze';
  if (lower.includes('bisc')) return 'Bisque';
  if (lower.includes('lustre') || lower.includes('luster')) return 'Lustre';
  // Cone firings without glaze/bisc are typically bisque
  if (lower.includes('cone')) return 'Bisque';
  return null;
}

/**
 * Extract cone from program name (e.g., "Cone 05 Slow" -> "05")
 */
function extractCone(programName: string): string | null {
  const match = programName.match(/cone\s*(\d+|0\d+)/i);
  return match ? match[1] : null;
}

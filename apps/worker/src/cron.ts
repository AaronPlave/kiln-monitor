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

    // Get full view for latest_firing data (start time, starting temps)
    const viewResponse = await client.getFullView([serialNumber]);
    const viewKiln = viewResponse.kilns?.[0];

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

    // Cooling threshold: 200°F and 3 consecutive readings
    const COOLING_THRESHOLD = 200;
    const CONSECUTIVE_READINGS_REQUIRED = 3;

    // Get or create firing session
    let session = await db.getActiveFiringSession(externalId);

    // State machine for firing/cooling lifecycle
    if (isFiring && !session) {
      // New firing started - create session
      console.log(`[CRON] New firing detected for ${externalId}`);

      // Get actual start time from Bartlett API (Unix timestamp in milliseconds)
      const latestFiring = viewKiln?.latest_firing;
      let actualStartTime: string | null = null;
      if (latestFiring?.start_time) {
        // start_time is a Unix timestamp in milliseconds as a string
        const timestamp = parseInt(latestFiring.start_time);
        if (!isNaN(timestamp)) {
          actualStartTime = new Date(timestamp).toISOString();
        }
      }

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
        actual_start_time: actualStartTime,
        starting_temp_z1: latestFiring?.starting_temp?.z1 ?? null,
        starting_temp_z2: latestFiring?.starting_temp?.z2 ?? null,
        starting_temp_z3: latestFiring?.starting_temp?.z3 ?? null,
        cooled_at: null,
        cooling_threshold_count: 0,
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
    } else if (isFiring && session?.status === 'cooling') {
      // Kiln restarted during cooling - start a new session
      console.log(`[CRON] Kiln restarted during cooling for ${externalId}, creating new session`);

      // Mark the cooling session as complete (it won't reach cool threshold)
      await db.updateFiringSession(session.id, {
        status: 'complete',
        cooled_at: null, // Never reached cool threshold
      });

      // Get actual start time from Bartlett API
      const latestFiring = viewKiln?.latest_firing;
      let actualStartTime: string | null = null;
      if (latestFiring?.start_time) {
        const timestamp = parseInt(latestFiring.start_time);
        if (!isNaN(timestamp)) {
          actualStartTime = new Date(timestamp).toISOString();
        }
      }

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
        actual_start_time: actualStartTime,
        starting_temp_z1: latestFiring?.starting_temp?.z1 ?? null,
        starting_temp_z2: latestFiring?.starting_temp?.z2 ?? null,
        starting_temp_z3: latestFiring?.starting_temp?.z3 ?? null,
        cooled_at: null,
        cooling_threshold_count: 0,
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
      // Log temperature data during active firing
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

    if (!isFiring && session?.status === 'firing') {
      // Firing just ended - transition to cooling
      console.log(`[CRON] Firing ended for ${externalId}, entering cooling phase`);
      await db.updateFiringSession(session.id, {
        status: mode === 'Error' ? 'error' : 'cooling',
        ended_at: new Date().toISOString(),
        cooling_threshold_count: 0,
      });
      // Update session object for cooling logic below
      session = await db.getFiringSession(session.id);
    }

    if (!isFiring && session?.status === 'cooling') {
      // Log temperature data during cooling
      await db.addTemperatureLog({
        session_id: session.id,
        timestamp: new Date().toISOString(),
        t1: statusResponse.t1,
        t2: statusResponse.t2,
        t3: statusResponse.t3,
        set_point: null,
        segment: 'Cooling',
        firing_time: null,
        hold_remaining: null,
        etr: null,
        mode: mode,
        error_text: statusResponse.errorText !== 'No Errors' ? statusResponse.errorText : null,
      });

      // Check if all temps below cooling threshold
      const allTempsBelowThreshold =
        statusResponse.t1 < COOLING_THRESHOLD &&
        statusResponse.t2 < COOLING_THRESHOLD &&
        statusResponse.t3 < COOLING_THRESHOLD;

      if (allTempsBelowThreshold) {
        const newCount = (session.cooling_threshold_count ?? 0) + 1;
        console.log(`[CRON] Cooling: ${externalId} below ${COOLING_THRESHOLD}°F (${newCount}/${CONSECUTIVE_READINGS_REQUIRED})`);

        if (newCount >= CONSECUTIVE_READINGS_REQUIRED) {
          // Kiln has cooled down
          console.log(`[CRON] Kiln ${externalId} has cooled to safe temperature`);
          await db.updateFiringSession(session.id, {
            status: 'complete',
            cooled_at: new Date().toISOString(),
            cooling_threshold_count: newCount,
          });
        } else {
          await db.updateFiringSession(session.id, {
            cooling_threshold_count: newCount,
          });
        }
      } else {
        // Reset counter if temps went back up
        if (session.cooling_threshold_count > 0) {
          console.log(`[CRON] Cooling: ${externalId} temps rose above threshold, resetting counter`);
          await db.updateFiringSession(session.id, {
            cooling_threshold_count: 0,
          });
        }
        console.log(`[CRON] Cooling: ${externalId} at ${statusResponse.t1}°F / ${statusResponse.t2}°F / ${statusResponse.t3}°F`);
      }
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

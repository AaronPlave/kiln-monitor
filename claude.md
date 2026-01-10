# Kiln Monitor - Claude Code Context

This document contains important context, lessons learned, and technical details for AI assistants working on this project.

## Project Overview

A custom kiln monitoring PWA that replaces the Bartlett KilnAid app with better charting, persistent data logging, and multi-device access.

### Architecture

```
┌─────────────────┐     ┌──────────────────────┐     ┌─────────────────┐
│  React PWA      │────▶│  Cloudflare Worker   │────▶│  Bartlett API   │
│  (CF Pages)     │◀────│  (API + CRON)        │◀────│  (KilnAid)      │
└─────────────────┘     └──────────┬───────────┘     └─────────────────┘
                                   │
                                   ▼
                        ┌──────────────────────┐
                        │  Cloudflare D1       │
                        │  (SQLite DB)         │
                        └──────────────────────┘
```

### Tech Stack
- **Frontend**: React + TypeScript, Vite, TailwindCSS, Recharts
- **Backend**: Cloudflare Workers (Hono framework)
- **Database**: Cloudflare D1 (SQLite)
- **Hosting**: Cloudflare Pages

---

## Bartlett API Documentation

See APIs-sample.txt for example API responses.

### Authentication

```
POST https://bartinst-user-service-prod.herokuapp.com/login
Body: {"email":"...","password":"..."}
Response: {"status":"ok","authentication_token":"AXeNDL...","email":"..."}
```

All subsequent requests need these headers:
```
auth-token: binst-cookie=<authentication_token>
email: <user_email>
kaid-version: kaid-plus
x-app-name-token: kiln-aid
Content-Type: application/json
```

### Key Endpoints

| Endpoint | Method | Body | Purpose |
|----------|--------|------|---------|
| `/kilns/all` | GET | - | List user's kilns → `[{serialNumber, externalId}]` |
| `/kilnaid-data/status` | POST | `{externalIds:[...]}` | Live status (temps, setpoint, segment, hold time) |
| `/kilns/slim` | POST | `{ids:[serialNumber]}` | Quick status with ETR |
| `/kilns/view` | POST | `{ids:[serialNumber]}` | Full details + diagnostics |
| `/singleFiring/:externalId` | GET | - | All firing data points (t1,t2,t3,timestamp) |

### Key Response Fields

**From `/kilnaid-data/status`:**
- `t1`, `t2`, `t3` - Zone temperatures
- `setPoint` - Target temperature
- `mode` - "Firing", "Idle", etc.
- `segment` - "Hold 1 of 6"
- `firingTime` - "11:11" (elapsed)
- `holdRemainingTime` - "5:25"
- `programName` - "Cone 05 Slow"
- `unformattedProgramSegments` - Array of `{num, t, hr, mn, rt}` where:
  - `num` - Segment number
  - `t` - Target temperature
  - `hr` - Hold hours
  - `mn` - Hold minutes
  - `rt` - Ramp rate (°F/hour), 0 or 9999 means "FULL" (instant ramp)

**From `/kilns/slim`:**
- `status.firing.etr` - "17h 8m" (estimated time remaining)
- `status.firing.startTime` - ISO timestamp of firing start
- `status.firing.startingTemps` - `{z1, z2, z3}` starting temperatures

**From `/singleFiring`:**
- `firing[]` - Array of segments, each with `dataPoints[]`
- Each dataPoint: `{t1, t2, t3, fire_hour, fire_min, statusCreatedAt}`
- Data logged ~every 30 seconds

### API Behavior Notes
- **No WebSockets** - Uses polling only
- **No historical firings endpoint** - Only current/latest firing data available
- **Token does not expire** frequently - Long-lived session tokens
- **Rate limits unknown** - We poll every 60 seconds to be safe
- **firingTime can reset** - The Bartlett `firingTime` field can reset during a firing; use our own start time tracking

---

## Session Status State Machine

```
firing → cooling → complete
           ↓
         error
```

### Status Definitions
- **firing**: Kiln is actively firing (mode = "Firing")
- **cooling**: Firing complete, kiln cooling down (mode != "Firing", temp > 200°F)
- **complete**: Kiln cooled to safe temperature (all temps < 200°F for 3 consecutive readings)
- **error**: Kiln reported an error

### Important Constants
- **COOLING_THRESHOLD**: 200°F (safe to open kiln)
- **CONSECUTIVE_READINGS_REQUIRED**: 3 (readings below threshold before marking complete)

### CRON Job State Transitions
```
if (isFiring && !session) → Create session with status='firing'
if (isFiring && session) → Log temps, reset cooling_threshold_count to 0
if (!isFiring && session.status === 'firing') → Transition to 'cooling', set ended_at
if (!isFiring && session.status === 'cooling'):
  - Log temperature data (continue tracking during cooling)
  - If ALL temps < 200°F: increment cooling_threshold_count
  - Else: reset cooling_threshold_count to 0
  - If cooling_threshold_count >= 3: set status='complete', set cooled_at
if (isFiring && session.status === 'cooling') → Start NEW session (user restarted kiln)
```

---

## Database Schema Notes

### Key Tables
- `firing_sessions` - One record per firing, tracks status transitions
- `temperature_logs` - Data points logged every minute during firing AND cooling
- `program_segments` - Segment details captured at firing start

### Important Fields
- `firing_sessions.actual_start_time` - From Bartlett API, more reliable than our `started_at`
- `firing_sessions.starting_temp_z1/z2/z3` - Starting temps from Bartlett API
- `firing_sessions.ended_at` - When firing portion ended (transitioned to cooling)
- `firing_sessions.cooled_at` - When kiln reached safe temp (cooling complete)
- `firing_sessions.cooling_threshold_count` - Counter for consecutive readings below 200°F

---

## Chart Implementation Details

### Recharts ReferenceArea Issues

**Problem**: Multi-day firings cause time strings like "8:46 AM" to repeat, breaking ReferenceArea positioning which uses string matching for x1/x2.

**Solution**: Use numeric index as the x-axis key, format with tickFormatter for display:
```typescript
// Add index-based key to data
const formattedData = data.map((point, index) => ({
  ...point,
  time: format(new Date(point.timestamp), 'h:mm a'),
  timeKey: `${index}`,  // Unique key for positioning
}));

// Use timeKey for data/positioning, tickFormatter for display
<XAxis
  dataKey="timeKey"
  tickFormatter={(value) => {
    const idx = parseInt(value, 10);
    return formattedData[idx]?.time ?? value;
  }}
/>

// ReferenceArea uses index strings
<ReferenceArea x1="0" x2="42" />
```

### Segment Detection

When detecting segment ranges from chart data:
1. Look for setPoint changes to identify segment boundaries
2. Exclude cooling data by finding the last index where setPoint > 0
3. Cap segment ranges at the last valid firing index

### Expected Profile Generation

The expected temperature profile is calculated from program segments:
- Each segment has targetTemp, rampRate, and holdMinutes
- Ramp rate of 0 or null means "FULL" (instant/9999°F per hour)
- Use `startingTemp` from Bartlett API for accurate profile start
- Profile should cut off at the end of the last segment (can't predict cooling)

### Schedule Deviation Calculation

```typescript
// Only calculate during ramp phases (not holds)
// Deviation in minutes = (actualTemp - expectedTemp) / (rampRate / 60)
```

---

## Common Issues & Solutions

### "Segment 1 showing as active during cooling"
**Cause**: `isActive` calculation didn't account for session completion
**Fix**: `const isActive = !isSessionComplete && currentSegment?.num === seg.num`

### "Chart segments not showing during cooling"
**Cause**: Time string duplicates across multi-day firings break ReferenceArea
**Fix**: Use index-based `timeKey` instead of time strings

### "Dashboard shows Complete instead of Cooling"
**Cause**: API wasn't returning session status separately from kiln mode
**Fix**: Added `activeSessionStatus` to `KilnStatusResponse`

### "Expected profile continues past firing end"
**Cause**: Profile generation didn't have a cutoff point
**Fix**: Cap expected profile at the last segment's end time

### "firingTime keeps resetting"
**Cause**: Bartlett's firingTime can reset during certain operations
**Fix**: Calculate elapsed time from our own `sessionStartTime` timestamp

---

## Development Notes

### Local Development
```bash
# Start worker locally
cd apps/worker && npm run dev

# Start web app
cd apps/web && npm run dev
```

### Deployment

**Worker (Cloudflare Workers):**
```bash
cd apps/worker && npx wrangler deploy
```
Or from root: `pnpm run dev:worker` for local, then deploy with the command above.

**Web (Cloudflare Pages):**
Push to main branch triggers automatic Cloudflare Pages build.

For local web development:
```bash
pnpm run dev  # Starts web app on localhost:5173
```

### Database Migrations
```bash
cd apps/worker
npx wrangler d1 migrations apply kiln-monitor-db
```

---

## UI/UX Decisions

### Status Colors
- **Firing**: Orange/red (`bg-status-firing`)
- **Cooling**: Amber (`bg-amber-500`)
- **Complete**: Green (`bg-status-complete`)
- **Error**: Red (`bg-status-error`)
- **Idle**: Gray (`bg-status-idle`)

### Time Display
- Use 12-hour format with am/pm: `h:mm a`
- Duration format: `Xh Ym` (e.g., "2h 45m")
- For durations under 1 hour: just minutes (e.g., "45m")

### Chart Display
- MiniChart on Dashboard: 15 minutes during firing, 30 minutes during cooling
- Full chart: Show all data with segment highlighting
- Segment colors: Alternating fills for visual distinction

---

## Testing Considerations

### Manual Testing Scenarios
1. Start a new firing - verify session created, temps logging
2. Mid-firing - verify segment transitions, expected profile accuracy
3. Firing completes - verify transition to cooling status
4. Cooling phase - verify temps continue logging, cooling duration shown
5. Kiln reaches 200°F - verify transition to complete after 3 readings
6. Error during firing - verify error status captured

### Edge Cases
- Kiln restarts during cooling → Should start new session
- Network interruption → CRON should recover gracefully
- Multi-day firings → Time display and chart should handle correctly

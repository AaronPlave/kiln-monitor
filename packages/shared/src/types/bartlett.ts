/**
 * Bartlett KilnAid API Types
 * Based on captured API responses from kilnaid.bartinst.com
 */

// ============ Authentication ============

export interface BartlettLoginRequest {
  email: string;
  password: string;
}

export interface BartlettLoginResponse {
  status: 'ok' | 'error';
  email: string;
  authentication_token: string;
  forcePasswordReset: boolean;
  needs_to_accept_new_terms_and_conditions: boolean;
  role: string;
}

// ============ Kiln List ============

export interface BartlettKilnListItem {
  serialNumber: string;
  externalId: string;
}

// ============ Kiln Status (/kilnaid-data/status) ============

export interface BartlettProgramSegment {
  num: number;
  t: number;      // Target temperature
  hr: number;     // Hold hours
  mn: number;     // Hold minutes
  rt: number;     // Ramp rate (°F/hour)
  _id: string;
}

export interface BartlettStatusResponse {
  updatedAt: string;
  externalId: string;
  alarmAbbreviation: string;
  errorText: string;
  mode: 'Firing' | 'Idle' | 'Complete' | 'Error';
  t1: number;
  t2: number;
  t3: number;
  programName: string;
  unformattedProgramSegments: BartlettProgramSegment[];
  temperatureScale: 'F' | 'C';
  setPoint: number;
  segment: string;  // "Hold 1 of 6", "Ramp 2 of 6"
  numZones: number;
  name: string;
  delayStart: string;
  holdRemainingTime: string;  // "5:25"
  firingTime: string;         // "11:11"
  programSegments: Array<{
    segmentNumber?: number;
    dataPoints: Array<{
      temp: number;
      time: string;
    }>;
  }>;
}

// ============ Slim Status (/kilns/slim) ============

export interface BartlettSlimResponse {
  kilns: Array<{
    _id: string;
    mac_address: string;
    serial_number: string;
    status: {
      firing?: {
        hold_min: number;
        hold_hour: number;
        start_min: number;
        start_hour: number;
        etr: string;  // "17h 8m"
      };
    };
    external_id: string;
    updatedAt: string;
    mode: 'Firing' | 'Idle' | 'Complete' | 'Error';
    t1: number;
    t2: number;
    t3: number;
    t_scale: 'F' | 'C';
    num_zones: number;
  }>;
}

// ============ Full View (/kilns/view) ============

export interface BartlettDiagnostics {
  date: string;
  a1: number;  // Amperage zone 1
  a2: number;
  a3: number;
  nl: number;  // No load voltage
  fl: number;  // Full load voltage
  v1: number;  // Voltage 1 (multiply by 0.01 for actual)
  v2: number;
  v3: number;
  vs: number;
  board_t: number;  // Board temperature
  last_err: number; // 255 = no error
}

export interface BartlettViewResponse {
  kilns: Array<{
    name: string;
    mac_address: string;
    serial_number: string;
    product: string;
    is_premium: boolean;
    latest_firing: {
      start_time: string;  // Unix timestamp in milliseconds as string
      ended: boolean;
      update_time: string;
      just_ended: boolean;
      starting_temp: {
        z1: number;
        z2: number;
        z3: number;
      };
    };
    status: {
      alarm: string;
      diag: BartlettDiagnostics;
      error: {
        err_text: string;
        err_num: number;
      };
      firing: {
        set_pt: number;
        step: string;
        fire_min: number;
        fire_hour: number;
        hold_min: number;
        hold_hour: number;
        start_min: number;
        start_hour: number;
        cost: string;
        max_temp: number;
        etr: string;
        cost_raw: number;
      };
      fw: string;
      num_fire: number;
      mode: string;
      t1: number;
      t2: number;
      t3: number;
    };
    config: {
      err_codes: string;
      t_scale: 'F' | 'C';
      no_load: number;
      full_load: number;
      num_zones: number;
    };
    program: {
      name: string;
      type: string;  // "Bisc", "Glaze", etc.
      num_steps: number;
      alarm_t: number;
      speed: string;
      cone: string;
      steps: BartlettProgramSegment[];
    };
    external_id: string;
    firings_count: number;
  }>;
}

// ============ Single Firing Data (/singleFiring/:id) ============

export interface BartlettFiringDataPoint {
  t1: number;
  t2: number;
  t3: number;
  fire_hour: number;
  fire_min: number;
  statusCreatedAt: string;
  _id: string;
}

export interface BartlettSingleFiringResponse {
  mac_address: string;
  serial_number: string;
  external_id: string;
  number_firings: number;
  programName: string;
  programSegments: BartlettProgramSegment[];
  firing: Array<{
    segmentName: string;
    dataPoints: BartlettFiringDataPoint[];
  }>;
}

// ============ Request Headers ============

export interface BartlettRequestHeaders {
  'auth-token': string;
  'email': string;
  'kaid-version': 'kaid-plus';
  'x-app-name-token': 'kiln-aid';
  'Content-Type': 'application/json';
}

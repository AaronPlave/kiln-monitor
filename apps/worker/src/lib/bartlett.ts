/**
 * Bartlett KilnAid API Client
 */

import type {
  BartlettLoginResponse,
  BartlettKilnListItem,
  BartlettStatusResponse,
  BartlettSlimResponse,
  BartlettViewResponse,
  BartlettSingleFiringResponse,
} from '@kiln-monitor/shared';

const AUTH_URL = 'https://bartinst-user-service-prod.herokuapp.com';
const KILN_URL = 'https://kiln.bartinst.com';

interface BartlettCredentials {
  email: string;
  password: string;
}

interface AuthState {
  token: string;
  email: string;
  expiresAt: number;
}

// Cache auth token (tokens seem long-lived but we'll refresh every hour to be safe)
let authCache: AuthState | null = null;
const TOKEN_TTL = 60 * 60 * 1000; // 1 hour

export class BartlettClient {
  private credentials: BartlettCredentials;

  constructor(email: string, password: string) {
    this.credentials = { email, password };
  }

  private async getAuthToken(): Promise<string> {
    // Return cached token if valid
    if (authCache && authCache.expiresAt > Date.now()) {
      return authCache.token;
    }

    // Login to get new token
    const response = await fetch(`${AUTH_URL}/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'kaid-version': 'kaid-plus',
      },
      body: JSON.stringify({
        email: this.credentials.email,
        password: this.credentials.password,
      }),
    });

    if (!response.ok) {
      throw new Error(`Bartlett login failed: ${response.status}`);
    }

    const data = await response.json() as BartlettLoginResponse;

    if (data.status !== 'ok') {
      throw new Error('Bartlett login failed: invalid credentials');
    }

    // Cache the token
    authCache = {
      token: data.authentication_token,
      email: data.email,
      expiresAt: Date.now() + TOKEN_TTL,
    };

    return authCache.token;
  }

  private async makeRequest<T>(
    url: string,
    method: 'GET' | 'POST' = 'GET',
    body?: object
  ): Promise<T> {
    const token = await this.getAuthToken();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'auth-token': `binst-cookie=${token}`,
      'email': this.credentials.email,
      'kaid-version': 'kaid-plus',
      'x-app-name-token': 'kiln-aid',
    };

    const response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      throw new Error(`Bartlett API error: ${response.status} ${response.statusText}`);
    }

    return response.json() as Promise<T>;
  }

  /**
   * Get list of user's kilns
   */
  async getKilns(): Promise<BartlettKilnListItem[]> {
    return this.makeRequest<BartlettKilnListItem[]>(
      `${KILN_URL}/kilns/all`
    );
  }

  /**
   * Get detailed status for kilns (temps, setpoint, segment, etc.)
   */
  async getStatus(externalIds: string[]): Promise<BartlettStatusResponse[]> {
    return this.makeRequest<BartlettStatusResponse[]>(
      `${KILN_URL}/kilnaid-data/status`,
      'POST',
      { externalIds }
    );
  }

  /**
   * Get slim status with ETR
   */
  async getSlimStatus(serialNumbers: string[]): Promise<BartlettSlimResponse> {
    return this.makeRequest<BartlettSlimResponse>(
      `${KILN_URL}/kilns/slim`,
      'POST',
      { ids: serialNumbers }
    );
  }

  /**
   * Get full kiln view with diagnostics
   */
  async getFullView(serialNumbers: string[]): Promise<BartlettViewResponse> {
    const token = await this.getAuthToken();
    return this.makeRequest<BartlettViewResponse>(
      `${KILN_URL}/kilns/view?token=${token}&user_email=${encodeURIComponent(this.credentials.email)}`,
      'POST',
      { ids: serialNumbers }
    );
  }

  /**
   * Get firing data points for current firing
   */
  async getSingleFiring(externalId: string): Promise<BartlettSingleFiringResponse> {
    return this.makeRequest<BartlettSingleFiringResponse>(
      `${KILN_URL}/singleFiring/${externalId}`
    );
  }
}

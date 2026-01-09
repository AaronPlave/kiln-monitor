import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { kilnRoutes } from './routes/kiln';
import { firingRoutes } from './routes/firings';
import { handleCron } from './cron';

export interface Env {
  DB: D1Database;
  BARTLETT_EMAIL: string;
  BARTLETT_PASSWORD: string;
  ENVIRONMENT: string;
}

const app = new Hono<{ Bindings: Env }>();

// CORS for frontend
app.use('*', cors({
  origin: '*', // In production, restrict to your domain
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowHeaders: ['Content-Type'],
}));

// Health check
app.get('/', (c) => {
  return c.json({
    status: 'ok',
    service: 'kiln-monitor-api',
    timestamp: new Date().toISOString()
  });
});

// API routes
app.route('/api/kiln', kilnRoutes);
app.route('/api/firings', firingRoutes);

// Export for Cloudflare Workers
export default {
  fetch: app.fetch,

  // CRON handler - runs every minute
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(handleCron(env));
  },
};

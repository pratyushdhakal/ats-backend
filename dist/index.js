import 'dotenv/config';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { db } from './db/index.js';
import { cors } from 'hono/cors';
import { authRoute } from './modules/auth/auth.route.js';
import { requireAuth } from './modules/auth/session.middleware.js';
import { HTTPException } from 'hono/http-exception';
import { APIError } from 'better-auth/api';
import { logger } from 'hono/logger';
const app = new Hono();
const corsOrigin = process.env.CORS_ORIGIN ?? 'http://localhost:3000';
app.onError((err, c) => {
    if (err instanceof HTTPException) {
        return c.json({ message: err.message }, err.status);
    }
    if (err instanceof APIError) {
        const status = (err.statusCode ?? 400);
        return c.json({ message: err.body?.message ?? err.message }, status);
    }
    console.error(err);
    return c.json({ message: 'Internal error' }, 500);
});
app.use("*", logger());
app.use('/*', cors({
    origin: corsOrigin,
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['POST', 'GET', 'OPTIONS'],
    credentials: true,
}));
app.route('/api/auth', authRoute);
app.get('/', (c) => {
    return c.text('Hello Hono!');
});
app.get('/health', async (c) => {
    try {
        await db.execute('select 1');
        return c.json({ status: 'ok', db: 'connected' });
    }
    catch (e) {
        return c.json({ status: 'error', db: 'disconnected', error: String(e) }, 500);
    }
});
app.get('/me', requireAuth, (c) => {
    const user = c.get('user');
    return c.json({ user });
});
serve({
    fetch: app.fetch,
    port: 3000
}, (info) => {
    console.log(`Server is running on http://localhost:${info.port}`);
});

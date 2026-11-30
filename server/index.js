import './loadEnv.js';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.js';
import sessionsRoutes from './routes/sessions.js';
import socialRoutes from './routes/social.js';
import academicsRoutes from './routes/academics.js';
import chatRoutes from './routes/chat.js';
import communitiesRoutes from './routes/communities.js';
import { errorHandler } from './middleware/errorHandler.js';
import { isSupabaseConfigured } from './services/supabaseClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    try {
      const { hostname } = new URL(origin);
      if (
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname.endsWith('.vercel.app')
      ) {
        return callback(null, true);
      }
    } catch {
      return callback(null, false);
    }
    return callback(null, false);
  },
  credentials: true,
}));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/sessions', sessionsRoutes);
app.use('/api/social', socialRoutes);
app.use('/api/academics', academicsRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/communities', communitiesRoutes);

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: Date.now(),
    environment: process.env.VERCEL ? 'vercel' : 'node',
    database: isSupabaseConfigured() ? 'supabase' : 'local',
  });
});

app.use('/api/*', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Production: serve built client SPA assets when running standalone Node
if (!process.env.VERCEL) {
  const distPath = path.resolve(__dirname, '../client/dist');
  if (fs.existsSync(distPath)) {
    console.log(`📦 Serving production build from: ${distPath}`);
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
}

app.use(errorHandler);

// Only bind port when not running inside Vercel Serverless
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`🌸 Mochi Study & Accountability server running on port ${PORT}`);
  });
}

export default app;

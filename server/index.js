import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from server dir or root dir
dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.js';
import sessionsRoutes from './routes/sessions.js';
import socialRoutes from './routes/social.js';
import academicsRoutes from './routes/academics.js';
import chatRoutes from './routes/chat.js';
import communitiesRoutes from './routes/communities.js';
import { errorHandler } from './middleware/errorHandler.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors({
  origin: (origin, callback) => {
    callback(null, true);
  },
  credentials: true,
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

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
    database: (process.env.SUPABASE_URL && (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY))
      ? 'supabase'
      : 'local',
  });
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

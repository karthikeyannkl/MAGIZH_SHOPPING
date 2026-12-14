// Unified Express Server for MAGIZH SHOPPING + MG MEMBERSHIP
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { initDatabase, persistDatabase, getDb } from './db.js';
import { apiRouter } from './api.js';
import { backupService } from './backupService.js';
import { initMgMembershipSchema } from './mg/mgSchema.js';
import { mgApiRouter } from './mg/mgApi.js';
import { mgCompanyAndExpiryService } from './mg/services/mgCompanyAndExpiryService.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, '..', 'dist');

const app = express();
const PORT = process.env.PORT || 3002;

// Middleware
app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Ensure upload directories exist and serve uploaded payment screenshots & QR images statically
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const SCREENSHOTS_DIR = path.join(UPLOADS_DIR, 'screenshots');
const QR_DIR = path.join(UPLOADS_DIR, 'qr');
if (!fs.existsSync(SCREENSHOTS_DIR)) fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
if (!fs.existsSync(QR_DIR)) fs.mkdirSync(QR_DIR, { recursive: true });
app.use('/uploads', express.static(UPLOADS_DIR));

// Unified Health Check
app.get(['/healthz', '/health', '/api/health'], (req, res) => {
  let dbResetEpoch = 'v6-default';
  try {
    const db = getDb();
    if (db) {
      const r = db.exec("SELECT value_json FROM store_settings WHERE key = 'db_reset_epoch'");
      if (r[0]?.values?.[0]?.[0]) dbResetEpoch = String(r[0].values[0][0]);
    }
  } catch (_) {}
  res.status(200).json({
    status: 'healthy',
    service: 'MAGIZH SHOPPING + MG MEMBERSHIP Unified Backend',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: 'connected',
    dbResetEpoch,
    modules: ['shopping', 'mg-membership'],
    version: '6.5.0',
  });
});

// Mount Unified MG Membership API router at /api/mg
app.use('/api/mg', mgApiRouter);

// Mount Existing Magizh Shopping API router at /api
app.use('/api', apiRouter);

// Serve public directory (Magizh branding & media)
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
}

// Serve Unified Frontend Build (dist)
if (process.env.NODE_ENV === 'production' || fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      } else if (filePath.includes('assets')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    }
  }));

  const indexPath = path.join(DIST_DIR, 'index.html');
  const serveIndex = (req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.sendFile('index.html', { root: DIST_DIR });
  };

  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/uploads') && fs.existsSync(indexPath)) {
      return serveIndex(req, res);
    }
    next();
  });
}

// Graceful shutdown with atomic SQLite database persistence
const handleShutdown = (signal) => {
  console.log(`[Magizh Unified Server] Received ${signal}. Persisting database before exiting...`);
  try {
    persistDatabase();
    console.log('[Magizh Unified Server] Database successfully persisted.');
  } catch (err) {
    console.error('[Magizh Unified Server] Error during shutdown persistence:', err);
  }
  process.exit(0);
};

process.on('SIGINT', () => handleShutdown('SIGINT'));
process.on('SIGTERM', () => handleShutdown('SIGTERM'));

// Start Server
async function start() {
  try {
    await initDatabase();
    initMgMembershipSchema();
    // V6.6 Automatic idempotent membership wallet expiry sweep (startup + hourly)
    try {
      const sweep = mgCompanyAndExpiryService.processExpiredBatches({ processedBy: 'System:StartupSweep' });
      if (sweep.expiredBatchesCount > 0) {
        console.log(`[ExpirySweep] Settled ${sweep.expiredBatchesCount} expired batch(es) to Company Account MG786369.`);
      }
      setInterval(() => {
        try {
          mgCompanyAndExpiryService.processExpiredBatches({ processedBy: 'System:HourlySweep' });
        } catch (_) {}
      }, 60 * 60 * 1000).unref();
    } catch (e) {
      console.warn('[ExpirySweep] Startup note:', e.message);
    }
    backupService.startScheduler();
    app.listen(PORT, '0.0.0.0', () => {
      console.log('========================================================================');
      console.log(` MAGIZH SHOPPING + MG MEMBERSHIP – UNIFIED APPLICATION SERVER`);
      console.log(` Server listening on 0.0.0.0:${PORT}`);
      console.log(` Shopping & User Portal: http://localhost:${PORT}/`);
      console.log(` MG Membership Portal:   http://localhost:${PORT}/membership`);
      console.log(` Unified Admin Portal:   http://localhost:${PORT}/admin`);
      console.log('========================================================================');
    });
  } catch (err) {
    console.error('[Magizh Unified Server] Failed to start server:', err);
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  start();
}

export default app;

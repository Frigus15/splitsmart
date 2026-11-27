import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { SplitSmartDB } from './db.ts';
import { MongoSplitSmartDB } from './mongoDb.ts';
import { shutdownOcrWorker } from './ocr.ts';
import { createApiApp } from './routes.ts';
import type { SplitSmartStore } from './store.ts';

const envPath = path.join(process.cwd(), '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const port = Number(process.env.PORT ?? 3001);
const rawMongoUri = process.env.MONGODB_URI?.trim();
const hasPlaceholderPassword = Boolean(rawMongoUri && rawMongoUri.includes('<db_password>'));
if (hasPlaceholderPassword) {
  console.warn(
    '[mongodb] Replace <db_password> in .env with your Atlas password for madhavbhati2006_db_user; using local SQLite until then.'
  );
}
const mongoUri = hasPlaceholderPassword ? '' : rawMongoUri;

function loadSqliteMigrationSnapshot(sqlitePath: string) {
  if (!fs.existsSync(sqlitePath)) return null;
  const sqliteStore = new SplitSmartDB(sqlitePath, { skipSeed: true });
  try {
    return sqliteStore.exportSnapshot();
  } finally {
    sqliteStore.close();
  }
}

const db: SplitSmartStore = mongoUri
  ? await MongoSplitSmartDB.connect(mongoUri, {
      dbName: process.env.MONGODB_DB_NAME?.trim() || 'splitsmart',
      migrationSnapshot: loadSqliteMigrationSnapshot(
        process.env.SPLITSMART_DB_PATH ?? path.join(process.cwd(), 'data', 'splitsmart.db')
      ),
    })
  : new SplitSmartDB();

const app = createApiApp(db);

// In production (or after `npm run build`), serve the compiled Vite frontend from `dist/`
const distDir = path.join(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const server = app.listen(port, () => {
  console.log(`splitsmart running at http://localhost:${port} (database: ${db.backend})`);
});

function shutdown() {
  server.close(async () => {
    await shutdownOcrWorker();
    await db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

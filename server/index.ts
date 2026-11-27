import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { SplitSmartDB } from './db.ts';
import { shutdownOcrWorker } from './ocr.ts';
import { createApiApp } from './routes.ts';

const port = Number(process.env.PORT ?? 3001);
const db = new SplitSmartDB();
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
  console.log(`splitsmart running at http://localhost:${port}`);
});

function shutdown() {
  server.close(async () => {
    await shutdownOcrWorker();
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

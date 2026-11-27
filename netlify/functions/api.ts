import serverless from 'serverless-http';
import { MongoSplitSmartDB } from '../../server/mongoDb.ts';
import { createApiApp } from '../../server/routes.ts';
import type { SplitSmartStore } from '../../server/store.ts';

type LambdaEvent = {
  path?: string;
  rawPath?: string;
  requestPath?: string;
} & Record<string, unknown>;

function readEnv(key: string): string | undefined {
  const netlifyEnv = (
    globalThis as { Netlify?: { env?: { get?: (name: string) => string | undefined } } }
  ).Netlify?.env;
  const fromNetlify = netlifyEnv?.get?.(key)?.trim();
  return fromNetlify || process.env[key]?.trim();
}

function normalizeApiPath(rawPath: unknown): string | undefined {
  if (typeof rawPath !== 'string') return undefined;
  if (rawPath === '/.netlify/functions/api' || rawPath === '/.netlify/functions/api/') {
    return '/api';
  }
  if (rawPath.startsWith('/.netlify/functions/api/')) {
    return `/api/${rawPath.slice('/.netlify/functions/api/'.length)}`;
  }
  return rawPath;
}

let storePromise: Promise<SplitSmartStore> | null = null;
let handlerPromise: Promise<ReturnType<typeof serverless>> | null = null;

async function getStore(): Promise<SplitSmartStore> {
  if (!storePromise) {
    const rawMongoUri = readEnv('MONGODB_URI');
    const hasPlaceholder = Boolean(rawMongoUri && rawMongoUri.includes('<db_password>'));
    const mongoUri = hasPlaceholder ? '' : rawMongoUri;

    if (!mongoUri) {
      throw new Error(
        'MONGODB_URI is not configured in Netlify environment variables. Add MONGODB_URI and redeploy.'
      );
    }

    const geminiKey = readEnv('GEMINI_API_KEY');
    if (geminiKey && !process.env.GEMINI_API_KEY) {
      process.env.GEMINI_API_KEY = geminiKey;
    }

    const dbName = readEnv('MONGODB_DB_NAME') || 'splitsmart';
    storePromise = MongoSplitSmartDB.connect(mongoUri, {
      dbName,
      serverSelectionTimeoutMS: 8000,
    }).catch((err) => {
      storePromise = null;
      throw err;
    });
  }
  return storePromise;
}

async function getHandler(): Promise<ReturnType<typeof serverless>> {
  if (!handlerPromise) {
    handlerPromise = getStore()
      .then((store) => serverless(createApiApp(store)))
      .catch((err) => {
        handlerPromise = null;
        throw err;
      });
  }
  return handlerPromise;
}

export const handler = async (event: LambdaEvent, context: Record<string, unknown>) => {
  const normalizedEvent: LambdaEvent = {
    ...event,
    path: normalizeApiPath(event.path) ?? event.path,
    rawPath: normalizeApiPath(event.rawPath) ?? event.rawPath,
    requestPath: normalizeApiPath(event.requestPath) ?? event.requestPath,
  };

  try {
    const apiHandler = await getHandler();
    return await apiHandler(normalizedEvent, context);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database connection unavailable.';
    console.error('[netlify/functions/api] Request failed:', err);
    return {
      statusCode: 503,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ error: message }),
    };
  }
};

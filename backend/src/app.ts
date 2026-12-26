import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { db } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { redis } from './config/redis.js';
import { checkOrigin } from './middleware/auth.js';
import { errorHandler, routeNotFound } from './middleware/errors.js';
import { apiLimiter } from './middleware/rate-limit.js';
import { modules } from './modules/index.js';
import { buildOpenApi } from './utils/openapi.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: env.APP_URL.startsWith('https:') ? [] : null,
        },
      },
      strictTransportSecurity: env.APP_URL.startsWith('https:') ? undefined : false,
    }),
  );
  app.use(cors({ origin: new URL(env.APP_URL).origin, credentials: true }));
  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === '/health' },
      // Query strings can hold search terms, so only the path is logged.
      serializers: { req: (req) => ({ id: req.id, method: req.method, path: req.url?.split('?')[0] }), res: (res) => ({ statusCode: res.statusCode }) },
    }),
  );

  app.get('/health', async (_req, res) => {
    const database = await db.$queryRaw`SELECT 1`.then(
      () => true,
      () => false,
    );
    const ok = database && (!redis || redis.status === 'ready');
    res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'unavailable', database, redis: redis ? redis.status === 'ready' : null });
  });

  const document = buildOpenApi();
  app.get('/api/openapi.json', (_req, res) => res.json(document));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(document, { customSiteTitle: 'TeamFlow API' }));

  app.use('/api/v1', apiLimiter, checkOrigin, express.json({ limit: '200kb' }), cookieParser());
  for (const { basePath, router } of modules) app.use(`/api/v1${basePath}`, router);
  app.use('/api', routeNotFound);

  if (env.WEB_DIST) {
    const root = path.resolve(env.WEB_DIST);
    app.use('/assets', express.static(path.join(root, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(root));
    app.get('/{*path}', (_req, res) => res.sendFile(path.join(root, 'index.html')));
  }
  app.use(routeNotFound);
  app.use(errorHandler);
  return app;
}

import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import { requestIdMiddleware } from './middleware/requestId';
import agentsRouter from './routes/agents';
import approvalsRouter from './routes/approvals';
import auditRouter from './routes/audit';
import authRouter from './routes/auth';
import billingRouter from './routes/billing';
import docsRouter from './routes/docs';
import executionsRouter from './routes/executions';
import healthRouter from './routes/health';
import knowledgeRouter from './routes/knowledge';
import promptsRouter from './routes/prompts';
import providersRouter from './routes/providers';
import tenantsRouter from './routes/tenants';
import toolsRouter from './routes/tools';

export function createApp() {
  const app = express();

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(compression());
  app.use(express.json({ limit: '6mb' }));
  app.use(requestIdMiddleware);

  app.use('/', healthRouter);
  app.use('/api/docs', docsRouter);

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/tenants', tenantsRouter);
  app.use('/api/v1/providers', providersRouter);
  app.use('/api/v1/agents', agentsRouter);
  app.use('/api/v1/prompts', promptsRouter);
  app.use('/api/v1/tools', toolsRouter);
  app.use('/api/v1/knowledge', knowledgeRouter);
  app.use('/api/v1/executions', executionsRouter);
  app.use('/api/v1/approvals', approvalsRouter);
  app.use('/api/v1/billing', billingRouter);
  app.use('/api/v1/audit', auditRouter);

  app.use((req, res) => {
    res.status(404).json({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: `Endpoint ${req.method} ${req.originalUrl} not found`,
        requestId: req.requestId,
      },
    });
  });

  app.use(errorHandler);
  return app;
}

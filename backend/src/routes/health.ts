import { Router } from 'express';
import { getDb } from '../db/client';
import { getCache } from '../db/redis';
import { checkAiServiceProvidersHealth } from '../services/aiGatewayClient';
import { metricsCounter } from '../middleware/requestId';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'agentsphere-core-api', timestamp: new Date().toISOString() });
});

router.get('/ready', async (_req, res) => {
  try {
    const db = await getDb();
    await db.query('SELECT 1');
    const cache = getCache();
    const cachePing = await cache.ping();
    const aiHealth = await checkAiServiceProvidersHealth();

    res.json({
      status: 'ready',
      database: { mode: db.mode, status: 'connected' },
      cache: { mode: cache.mode, ping: cachePing },
      aiService: aiHealth,
    });
  } catch (err: any) {
    res.status(503).json({ status: 'not_ready', error: err?.message || 'Dependency check failed' });
  }
});

router.get('/metrics', async (req, res) => {
  const db = await getDb();
  const [tenantsRes, execsRes, docsRes] = await Promise.all([
    db.query<{ cnt: string | number }>('SELECT COUNT(*) AS cnt FROM tenants'),
    db.query<{ cnt: string | number }>('SELECT COUNT(*) AS cnt FROM executions'),
    db.query<{ cnt: string | number }>('SELECT COUNT(*) AS cnt FROM documents'),
  ]);
  const tenantsCount = Number(tenantsRes.rows[0]?.cnt || 0);
  const execsCount = Number(execsRes.rows[0]?.cnt || 0);
  const docsCount = Number(docsRes.rows[0]?.cnt || 0);

  if (req.header('accept')?.includes('text/plain')) {
    res.setHeader('Content-Type', 'text/plain');
    return res.send(
      [
        `agentsphere_http_requests_total ${metricsCounter.totalRequests}`,
        `agentsphere_http_errors_total ${metricsCounter.errorResponses}`,
        `agentsphere_executions_started_total ${metricsCounter.executionsStarted}`,
        `agentsphere_tenants_total ${tenantsCount}`,
        `agentsphere_executions_total ${execsCount}`,
        `agentsphere_documents_total ${docsCount}`,
      ].join('\n')
    );
  }

  res.json({
    http_requests_total: metricsCounter.totalRequests,
    http_errors_total: metricsCounter.errorResponses,
    executions_started_total: metricsCounter.executionsStarted,
    tenants_total: tenantsCount,
    executions_total: execsCount,
    documents_total: docsCount,
  });
});

export default router;

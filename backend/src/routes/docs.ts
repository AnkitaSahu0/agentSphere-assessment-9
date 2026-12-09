import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import yaml from 'js-yaml';
import swaggerUi from 'swagger-ui-express';

const router = Router();

function loadOpenApiSpec(): Record<string, any> {
  const candidates = [
    path.resolve(process.cwd(), '../docs/openapi.yaml'),
    path.resolve(process.cwd(), 'docs/openapi.yaml'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return yaml.load(fs.readFileSync(p, 'utf8')) as Record<string, any>;
    }
  }
  return { openapi: '3.1.0', info: { title: 'AgentSphere Core API', version: '1.0.0' }, paths: {} };
}

router.get('/openapi.json', (_req, res) => {
  res.json(loadOpenApiSpec());
});

router.use('/', swaggerUi.serve, (req: any, res: any, next: any) => {
  const spec = loadOpenApiSpec();
  return swaggerUi.setup(spec, { customSiteTitle: 'AgentSphere API Docs' })(req, res, next);
});

export default router;

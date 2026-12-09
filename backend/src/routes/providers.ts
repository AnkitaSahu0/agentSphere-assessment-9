import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client';
import { requireAuth } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { decryptSecret, encryptSecret, maskSecret, newId } from '../services/crypto';
import { recordAudit } from '../services/audit';
import { checkAiServiceProvidersHealth } from '../services/aiGatewayClient';

const router = Router();
router.use(requireAuth);

const createProviderSchema = z.object({
  name: z.string().min(2).max(80),
  provider_type: z.enum(['local-mock', 'openai', 'anthropic', 'gemini', 'openai-compatible']),
  base_url: z.string().url().optional().or(z.literal('')).nullable(),
  default_model: z.string().min(1).max(100),
  api_key: z.string().optional().nullable(),
  is_default: z.boolean().optional().default(false),
  timeout_ms: z.number().int().min(1000).max(120000).optional().default(15000),
  max_retries: z.number().int().min(0).max(5).optional().default(2),
});

router.get('/', requirePermission('providers:read'), async (req, res, next) => {
  try {
    const db = await getDb();
    const { rows } = await db.query<any>(
      'SELECT * FROM provider_configs WHERE tenant_id = $1 ORDER BY is_default DESC, created_at DESC',
      [req.auth!.tenantId]
    );
    const sanitized = rows.map((r) => {
      let masked = 'Not configured';
      if (r.encrypted_api_key && r.key_iv && r.key_tag) {
        try {
          masked = maskSecret(decryptSecret(r.encrypted_api_key, r.key_iv, r.key_tag));
        } catch {
          masked = 'Encrypted (stored)';
        }
      }
      return {
        id: r.id,
        tenant_id: r.tenant_id,
        name: r.name,
        provider_type: r.provider_type,
        base_url: r.base_url,
        default_model: r.default_model,
        has_api_key: Boolean(r.encrypted_api_key),
        masked_api_key: masked,
        is_default: r.is_default,
        status: r.status,
        timeout_ms: r.timeout_ms,
        max_retries: r.max_retries,
        created_at: r.created_at,
      };
    });
    const gatewayHealth = await checkAiServiceProvidersHealth();
    res.json({ providers: sanitized, gatewayHealth });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('providers:manage'), async (req, res, next) => {
  try {
    const body = createProviderSchema.parse(req.body);
    const db = await getDb();
    const id = newId('prv');

    let enc: { ciphertext: string; iv: string; tag: string } | null = null;
    if (body.api_key && body.api_key.trim()) {
      enc = encryptSecret(body.api_key.trim());
    }

    await db.transaction(async (tx) => {
      if (body.is_default) {
        await tx.query('UPDATE provider_configs SET is_default = FALSE WHERE tenant_id = $1', [req.auth!.tenantId]);
      }
      await tx.query(
        `INSERT INTO provider_configs
          (id, tenant_id, name, provider_type, base_url, default_model, encrypted_api_key, key_iv, key_tag, is_default, status, timeout_ms, max_retries)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'active',$11,$12)`,
        [
          id,
          req.auth!.tenantId,
          body.name,
          body.provider_type,
          body.base_url || null,
          body.default_model,
          enc?.ciphertext || null,
          enc?.iv || null,
          enc?.tag || null,
          body.is_default,
          body.timeout_ms,
          body.max_retries,
        ]
      );
      await recordAudit(
        {
          tenantId: req.auth!.tenantId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorRole: req.auth!.role,
          action: 'provider.created',
          resourceType: 'provider_config',
          resourceId: id,
          requestId: req.requestId,
          metadata: { provider_type: body.provider_type, model: body.default_model },
        },
        tx
      );
    });

    res.status(201).json({
      provider: {
        id,
        name: body.name,
        provider_type: body.provider_type,
        default_model: body.default_model,
        is_default: body.is_default,
        has_api_key: Boolean(enc),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requirePermission('providers:manage'), async (req, res, next) => {
  try {
    const db = await getDb();
    const resDel = await db.query('DELETE FROM provider_configs WHERE id = $1 AND tenant_id = $2 RETURNING id', [
      req.params.id,
      req.auth!.tenantId,
    ]);
    if (!resDel.rows.length) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Provider config not found', requestId: req.requestId } });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;

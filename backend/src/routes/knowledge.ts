import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { getDb } from '../db/client';
import { requireAuth } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { newId } from '../services/crypto';
import { recordAudit } from '../services/audit';
import { processDocumentViaAiService } from '../services/aiGatewayClient';
import { searchTenantKnowledge } from '../services/retrieval';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

router.use(requireAuth);

const textUploadSchema = z.object({
  title: z.string().min(2).max(120),
  filename: z.string().min(1).max(200).optional(),
  mime_type: z.string().optional().default('text/markdown'),
  content: z.string().min(10),
  chunk_size: z.number().int().min(100).max(4000).optional().default(450),
  chunk_overlap: z.number().int().min(0).max(1000).optional().default(75),
});

const searchSchema = z.object({
  query: z.string().min(1).max(1000),
  top_k: z.number().int().min(1).max(20).optional().default(5),
  document_id: z.string().optional(),
});

router.get('/', requirePermission('knowledge:read'), async (req, res, next) => {
  try {
    const db = await getDb();
    const { rows } = await db.query(
      `SELECT id, tenant_id, title, filename, mime_type, file_size_bytes, content_hash, status, chunk_count, error_message, indexed_at, created_at
       FROM documents WHERE tenant_id = $1 ORDER BY created_at DESC`,
      [req.auth!.tenantId]
    );
    res.json({ documents: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/chunks', requirePermission('knowledge:read'), async (req, res, next) => {
  try {
    const db = await getDb();
    const { rows } = await db.query(
      `SELECT id, chunk_index, content, token_count, metadata, created_at
       FROM document_chunks
       WHERE document_id = $1 AND tenant_id = $2
       ORDER BY chunk_index ASC`,
      [req.params.id, req.auth!.tenantId]
    );
    res.json({ chunks: rows });
  } catch (err) {
    next(err);
  }
});

// Direct text/JSON ingestion
router.post('/ingest', requirePermission('knowledge:write'), async (req, res, next) => {
  try {
    const body = textUploadSchema.parse(req.body);
    const filename = body.filename || `${body.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    const docId = newId('doc');
    const contentHash = crypto.createHash('sha256').update(body.content).digest('hex');

    const processed = await processDocumentViaAiService({
      filename,
      mimeType: body.mime_type,
      rawText: body.content,
      tenantId: req.auth!.tenantId,
      documentId: docId,
      chunkSize: body.chunk_size,
      chunkOverlap: body.chunk_overlap,
    });

    const db = await getDb();
    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO documents
          (id, tenant_id, title, filename, mime_type, file_size_bytes, content_hash, raw_text, status, chunk_count, indexed_at, uploaded_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'indexed',$9,NOW(),$10)`,
        [
          docId,
          req.auth!.tenantId,
          body.title,
          filename,
          body.mime_type,
          Buffer.byteLength(body.content, 'utf8'),
          contentHash,
          processed.extracted_text,
          processed.chunk_count,
          req.auth!.userId,
        ]
      );

      for (const ch of processed.chunks) {
        await tx.query(
          `INSERT INTO document_chunks (id, tenant_id, document_id, chunk_index, content, token_count, metadata, embedding)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            newId('chk'),
            req.auth!.tenantId,
            docId,
            ch.chunk_index,
            ch.content,
            ch.token_count,
            JSON.stringify(ch.metadata),
            JSON.stringify(ch.embedding),
          ]
        );
      }

      await recordAudit(
        {
          tenantId: req.auth!.tenantId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorRole: req.auth!.role,
          action: 'knowledge.document_indexed',
          resourceType: 'document',
          resourceId: docId,
          requestId: req.requestId,
          metadata: { filename, chunk_count: processed.chunk_count, processing_ms: processed.processing_ms },
        },
        tx
      );
    });

    const created = (
      await db.query(
        'SELECT id, tenant_id, title, filename, mime_type, file_size_bytes, status, chunk_count, indexed_at, created_at FROM documents WHERE id = $1',
        [docId]
      )
    ).rows[0];
    res.status(201).json({ document: created, processing_ms: processed.processing_ms });
  } catch (err: any) {
    if (err?.message?.includes('Unsupported file') || err?.message?.includes('exceeds')) {
      return res.status(400).json({ error: { code: 'INVALID_DOCUMENT', message: err.message, requestId: req.requestId } });
    }
    next(err);
  }
});

// Multipart file upload (.txt, .md, .csv, .json, .pdf)
router.post('/upload', requirePermission('knowledge:write'), upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: { code: 'FILE_REQUIRED', message: 'Multipart file field "file" is required', requestId: req.requestId } });
    }
    const title = String(req.body.title || req.file.originalname);
    const docId = newId('doc');
    const contentHash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');

    const processed = await processDocumentViaAiService({
      filename: req.file.originalname,
      mimeType: req.file.mimetype,
      contentBase64: req.file.buffer.toString('base64'),
      tenantId: req.auth!.tenantId,
      documentId: docId,
    });

    const db = await getDb();
    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO documents
          (id, tenant_id, title, filename, mime_type, file_size_bytes, content_hash, raw_text, status, chunk_count, indexed_at, uploaded_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'indexed',$9,NOW(),$10)`,
        [
          docId,
          req.auth!.tenantId,
          title,
          req.file!.originalname,
          req.file!.mimetype,
          req.file!.size,
          contentHash,
          processed.extracted_text,
          processed.chunk_count,
          req.auth!.userId,
        ]
      );
      for (const ch of processed.chunks) {
        await tx.query(
          `INSERT INTO document_chunks (id, tenant_id, document_id, chunk_index, content, token_count, metadata, embedding)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [newId('chk'), req.auth!.tenantId, docId, ch.chunk_index, ch.content, ch.token_count, JSON.stringify(ch.metadata), JSON.stringify(ch.embedding)]
        );
      }
    });

    const created = (
      await db.query(
        'SELECT id, tenant_id, title, filename, mime_type, file_size_bytes, status, chunk_count, indexed_at, created_at FROM documents WHERE id = $1',
        [docId]
      )
    ).rows[0];
    res.status(201).json({ document: created, processing_ms: processed.processing_ms });
  } catch (err: any) {
    if (err?.message?.includes('Unsupported') || err?.message?.includes('Invalid') || err?.message?.includes('PDF')) {
      return res.status(400).json({ error: { code: 'INVALID_DOCUMENT', message: err.message, requestId: req.requestId } });
    }
    next(err);
  }
});

// Repeatable re-indexing (Assessment 05)
router.post('/:id/reindex', requirePermission('knowledge:write'), async (req, res, next) => {
  try {
    const db = await getDb();
    const docRes = await db.query<any>('SELECT * FROM documents WHERE id = $1 AND tenant_id = $2', [
      req.params.id,
      req.auth!.tenantId,
    ]);
    if (!docRes.rows.length) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found', requestId: req.requestId } });
    }
    const doc = docRes.rows[0];
    const chunkSize = Number(req.body?.chunk_size || 450);
    const chunkOverlap = Number(req.body?.chunk_overlap || 75);

    const processed = await processDocumentViaAiService({
      filename: doc.filename,
      mimeType: doc.mime_type,
      rawText: doc.raw_text,
      tenantId: req.auth!.tenantId,
      documentId: doc.id,
      chunkSize,
      chunkOverlap,
    });

    await db.transaction(async (tx) => {
      await tx.query('DELETE FROM document_chunks WHERE document_id = $1 AND tenant_id = $2', [doc.id, req.auth!.tenantId]);
      for (const ch of processed.chunks) {
        await tx.query(
          `INSERT INTO document_chunks (id, tenant_id, document_id, chunk_index, content, token_count, metadata, embedding)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [newId('chk'), req.auth!.tenantId, doc.id, ch.chunk_index, ch.content, ch.token_count, JSON.stringify(ch.metadata), JSON.stringify(ch.embedding)]
        );
      }
      await tx.query('UPDATE documents SET chunk_count = $2, indexed_at = NOW(), updated_at = NOW() WHERE id = $1', [
        doc.id,
        processed.chunk_count,
      ]);
    });

    res.json({ ok: true, chunk_count: processed.chunk_count, processing_ms: processed.processing_ms });
  } catch (err) {
    next(err);
  }
});

router.post('/search', requirePermission('knowledge:read'), async (req, res, next) => {
  try {
    const body = searchSchema.parse(req.body);
    const hits = await searchTenantKnowledge({
      tenantId: req.auth!.tenantId,
      query: body.query,
      topK: body.top_k,
      documentId: body.document_id,
    });
    res.json({ hits, tenant_id: req.auth!.tenantId });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requirePermission('knowledge:write'), async (req, res, next) => {
  try {
    const db = await getDb();
    const del = await db.query('DELETE FROM documents WHERE id = $1 AND tenant_id = $2 RETURNING id', [
      req.params.id,
      req.auth!.tenantId,
    ]);
    if (!del.rows.length) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document not found', requestId: req.requestId } });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;

import crypto from 'crypto';
import { getDb } from '../db/client';
import { embedTextsViaAiService } from './aiGatewayClient';

export interface RetrievalHit {
  chunk_id: string;
  document_id: string;
  document_title: string;
  chunk_index: number;
  content: string;
  score: number;
  metadata: Record<string, any>;
}

export function deterministicFallbackEmbed(text: string, dimensions = 64): number[] {
  const vec = new Array<number>(dimensions).fill(0);
  const tokens = text.toLowerCase().match(/[a-z0-9_]+/g) || [];
  if (!tokens.length) return vec;

  const features: Array<[string, number]> = [];
  for (const tok of tokens) {
    features.push([`w:${tok}`, 1.5]);
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 3; i++) {
        features.push([`c:${tok.slice(i, i + 3)}`, 0.35]);
      }
    }
  }

  for (const [feat, weight] of features) {
    const hash = crypto.createHash('sha256').update(feat).digest();
    const bucket = hash.readUInt32LE(0) % dimensions;
    const sign = (hash[4] & 1) === 0 ? 1 : -1;
    vec[bucket] += sign * weight;
  }

  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  return norm > 0 ? vec.map((v) => Number((v / norm).toFixed(6))) : vec;
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export async function searchTenantKnowledge(params: {
  tenantId: string;
  query: string;
  topK?: number;
  documentId?: string;
}): Promise<RetrievalHit[]> {
  const db = await getDb();
  const topK = Math.min(Math.max(params.topK ?? 4, 1), 20);
  const queryText = params.query.trim();
  if (!queryText) return [];

  let queryEmbedding: number[];
  try {
    const res = await embedTextsViaAiService([queryText]);
    queryEmbedding = res.embeddings[0];
  } catch {
    queryEmbedding = deterministicFallbackEmbed(queryText, 64);
  }

  // Strictly enforce tenant_id isolation at the SQL boundary
  const sqlParams: any[] = [params.tenantId];
  let docFilter = '';
  if (params.documentId) {
    sqlParams.push(params.documentId);
    docFilter = ` AND dc.document_id = $${sqlParams.length}`;
  }

  const { rows } = await db.query<{
    id: string;
    document_id: string;
    document_title: string;
    chunk_index: number;
    content: string;
    metadata: any;
    embedding: any;
  }>(
    `SELECT dc.id, dc.document_id, d.title AS document_title, dc.chunk_index, dc.content, dc.metadata, dc.embedding
     FROM document_chunks dc
     INNER JOIN documents d ON d.id = dc.document_id AND d.tenant_id = dc.tenant_id
     WHERE dc.tenant_id = $1 AND d.status = 'indexed'${docFilter}`,
    sqlParams
  );

  const queryTerms = new Set((queryText.toLowerCase().match(/[a-z0-9_]{2,}/g) || []));

  const scored: RetrievalHit[] = rows.map((row) => {
    const emb = Array.isArray(row.embedding) ? row.embedding.map(Number) : [];
    const vecScore = cosineSimilarity(queryEmbedding, emb);

    const lowerContent = row.content.toLowerCase();
    let keywordMatches = 0;
    queryTerms.forEach((t) => {
      if (lowerContent.includes(t)) keywordMatches += 1;
    });
    const lexicalBoost = queryTerms.size > 0 ? (keywordMatches / queryTerms.size) * 0.45 : 0;
    const score = Number(Math.max(0, vecScore * 0.65 + lexicalBoost).toFixed(4));

    return {
      chunk_id: row.id,
      document_id: row.document_id,
      document_title: row.document_title,
      chunk_index: row.chunk_index,
      content: row.content,
      score,
      metadata: typeof row.metadata === 'object' && row.metadata ? row.metadata : {},
    };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

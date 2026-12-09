'use client';

import React from 'react';
import { BookOpen, ExternalLink } from 'lucide-react';
import { API_BASE } from '@/lib/api';
import { Card, PageHeader } from '@/components/ui/primitives';

export default function DocsPage() {
  const apiRoot = API_BASE.replace(/\/api\/v1$/, '');

  const endpoints = [
    { method: 'POST', path: '/api/v1/auth/login', desc: 'Authenticate user and issue JWT access + refresh tokens' },
    { method: 'GET/POST', path: '/api/v1/agents', desc: 'List and create bounded AI agents with workflow steps & allowlists' },
    { method: 'POST', path: '/api/v1/prompts/:id/review', desc: 'Approve/reject and activate versioned system prompts' },
    { method: 'POST', path: '/api/v1/knowledge/ingest', desc: 'Chunk, embed, and index tenant-isolated knowledge documents via FastAPI' },
    { method: 'POST', path: '/api/v1/knowledge/search', desc: 'Hybrid vector + lexical search strictly scoped by tenant_id' },
    { method: 'POST', path: '/api/v1/executions', desc: 'Run idempotent bounded agent execution (supports SSE via /stream)' },
    { method: 'POST', path: '/api/v1/approvals/:id/decide', desc: 'Approve or reject paused tool invocation and resume execution' },
    { method: 'GET/POST', path: '/api/v1/billing/summary', desc: 'Fetch monthly token/spend quotas, model usage, and simulated invoice' },
    { method: 'POST', path: '/api/v1/audit/simulate-incident', desc: 'Run Assessment 15 incident containment drills' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assessment 13 • OpenAPI & System Architecture"
        title="API Reference & Service Boundaries"
        description="Interactive Swagger/OpenAPI specification, service ownership boundaries, and verification endpoints."
        actions={
          <a
            href={`${apiRoot}/api/docs`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            Open Swagger UI <ExternalLink className="h-4 w-4" />
          </a>
        }
      />

      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[var(--border)] px-5 py-3.5">
          <BookOpen className="h-4 w-4 text-[var(--accent)]" />
          <h2 className="font-display text-sm font-bold uppercase tracking-wider">Core REST API Endpoints (v1)</h2>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {endpoints.map((ep) => (
            <div key={ep.path} className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--accent)]">
                  {ep.method}
                </span>
                <code className="font-mono text-xs text-[var(--text)]">{ep.path}</code>
              </div>
              <p className="text-xs text-[var(--muted)]">{ep.desc}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

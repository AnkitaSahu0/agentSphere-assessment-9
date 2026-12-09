'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldCheck, Trash2, Wrench } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Button, Card, InputField, PageHeader, StatusBadge } from '@/components/ui/primitives';

export default function ToolsPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [toolType, setToolType] = useState<'builtin' | 'http_webhook' | 'knowledge_search'>('http_webhook');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [requiresApproval, setRequiresApproval] = useState(true);
  const [schemaText, setSchemaText] = useState(
    '{\n  "type": "object",\n  "required": ["summary"],\n  "properties": {\n    "summary": { "type": "string" },\n    "severity": { "type": "string" }\n  }\n}'
  );
  const [error, setError] = useState('');

  const { data } = useQuery({
    queryKey: ['tools'],
    queryFn: () => apiFetch<{ tools: any[] }>('/tools'),
  });
  const tools = data?.tools || [];

  const createMutation = useMutation({
    mutationFn: () => {
      let parsedSchema: Record<string, any> = {};
      try {
        parsedSchema = JSON.parse(schemaText);
      } catch {
        throw new Error('Input schema must be valid JSON');
      }
      return apiFetch('/tools', {
        method: 'POST',
        body: JSON.stringify({
          name,
          slug,
          description,
          tool_type: toolType,
          endpoint_url: toolType === 'http_webhook' ? endpointUrl : null,
          requires_approval: requiresApproval,
          input_schema: parsedSchema,
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tools'] });
      setShowCreate(false);
      setName('');
      setSlug('');
      setDescription('');
      setEndpointUrl('');
      setError('');
    },
    onError: (err: any) => setError(err?.message || 'Failed to register tool'),
  });

  const toggleApproval = useMutation({
    mutationFn: ({ id, requires_approval }: { id: string; requires_approval: boolean }) =>
      apiFetch(`/tools/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ requires_approval }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tools'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/tools/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tools'] }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assessment 02 & 04 • Tool Registry"
        title="Tool Registry & Allowlist Policies"
        description="Define JSON-Schema-validated tools, SSRF-protected webhooks, and human approval gates."
        actions={
          <Button onClick={() => setShowCreate((v) => !v)}>
            <Plus className="h-4 w-4" /> {showCreate ? 'Close' : 'Register Tool'}
          </Button>
        }
      />

      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {error}
        </div>
      )}

      {showCreate && (
        <Card className="p-5 sm:p-6">
          <h2 className="mb-4 font-display text-base font-bold">Register New Tool</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InputField label="Tool Name" placeholder="PagerDuty Escalation" value={name} onChange={(e) => setName(e.target.value)} />
            <InputField label="Slug (lowercase)" placeholder="pagerduty-alert" value={slug} onChange={(e) => setSlug(e.target.value)} />
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]">Tool Type</span>
              <select
                value={toolType}
                onChange={(e) => setToolType(e.target.value as any)}
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              >
                <option value="http_webhook">External HTTP Webhook (SSRF Guarded)</option>
                <option value="builtin">Built-in Deterministic Tool</option>
                <option value="knowledge_search">Tenant Knowledge Search</option>
              </select>
            </label>
            {toolType === 'http_webhook' && (
              <InputField
                label="HTTPS Endpoint URL"
                placeholder="https://hooks.example.com/incident"
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
              />
            )}
          </div>
          <div className="mt-4">
            <InputField
              label="Description"
              placeholder="Dispatches structured alert payloads to on-call teams"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <label className="mt-4 block space-y-1.5">
            <span className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]">Input JSON Schema</span>
            <textarea
              rows={5}
              value={schemaText}
              onChange={(e) => setSchemaText(e.target.value)}
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text)]"
            />
          </label>
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={requiresApproval}
              onChange={(e) => setRequiresApproval(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Require Human-in-the-Loop Approval before execution
          </label>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending}>
              Register Tool
            </Button>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {tools.map((t) => (
          <Card key={t.id} className="flex flex-col justify-between p-5">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-[var(--accent)]" />
                  <h3 className="font-display text-base font-bold">{t.name}</h3>
                </div>
                <StatusBadge status={t.requires_approval ? 'awaiting_approval' : 'active'} />
              </div>
              <p className="mt-1 font-mono text-xs text-[var(--accent)]">{t.slug} • {t.tool_type} • v{t.version}</p>
              <p className="mt-2 text-sm text-[var(--muted)]">{t.description}</p>
              {t.endpoint_url && (
                <p className="mt-2 truncate font-mono text-xs text-[var(--muted)]">Endpoint: {t.endpoint_url}</p>
              )}
              <pre className="mt-3 max-h-36 overflow-auto rounded border border-[var(--border)] bg-[var(--bg)] p-2.5 font-mono text-[11px] text-[var(--muted)]">
                {JSON.stringify(t.input_schema, null, 2)}
              </pre>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
              <button
                onClick={() => toggleApproval.mutate({ id: t.id, requires_approval: !t.requires_approval })}
                className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--muted)] hover:text-[var(--text)]"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
                {t.requires_approval ? 'Approval Gate: ON' : 'Approval Gate: OFF'}
              </button>
              <button
                onClick={() => deleteMutation.mutate(t.id)}
                className="text-xs text-[var(--muted)] hover:text-red-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

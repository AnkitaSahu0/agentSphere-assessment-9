'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Plus, Server, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Button, Card, InputField, PageHeader, StatusBadge } from '@/components/ui/primitives';

export default function ProvidersPage() {
  const qc = useQueryClient();
  const [showNew, setShowNew] = useState(false);
  const [name, setName] = useState('');
  const [providerType, setProviderType] = useState<'local-mock' | 'openai' | 'anthropic' | 'gemini' | 'openai-compatible'>('openai');
  const [defaultModel, setDefaultModel] = useState('gpt-4o-mini');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [error, setError] = useState('');

  const { data } = useQuery({
    queryKey: ['providers'],
    queryFn: () => apiFetch<{ providers: any[]; gatewayHealth: any }>('/providers'),
  });

  const providers = data?.providers || [];
  const gatewayHealth = data?.gatewayHealth;

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/providers', {
        method: 'POST',
        body: JSON.stringify({
          name,
          provider_type: providerType,
          default_model: defaultModel,
          base_url: baseUrl || null,
          api_key: apiKey || null,
          is_default: isDefault,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['providers'] });
      setShowNew(false);
      setName('');
      setApiKey('');
      setError('');
    },
    onError: (err: any) => setError(err?.message || 'Failed to save provider config'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/providers/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['providers'] }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assessment 06 & 08 • Model Provider Gateway"
        title="Model Provider Gateway & Encrypted Vault"
        description="Configure multi-provider routing with AES-256-GCM encrypted API keys, timeout/retry policies, and live FastAPI gateway health."
        actions={
          <Button onClick={() => setShowNew((v) => !v)}>
            <Plus className="h-4 w-4" /> {showNew ? 'Close' : 'Add Provider'}
          </Button>
        }
      />

      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* FastAPI Gateway Live Health */}
      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider">FastAPI Inference Gateway Status</h2>
          <StatusBadge status={gatewayHealth?.reachable ? 'healthy' : 'standby'} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {(gatewayHealth?.providers || []).map((gp: any) => (
            <div key={gp.provider} className="rounded border border-[var(--border)] bg-[var(--bg)] p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold">{gp.provider}</span>
                <StatusBadge status={gp.status} />
              </div>
              <p className="mt-1 font-mono text-[11px] text-[var(--muted)]">mode: {gp.mode}</p>
            </div>
          ))}
        </div>
      </Card>

      {showNew && (
        <Card className="p-5 sm:p-6">
          <h2 className="mb-4 font-display text-base font-bold">Configure Provider Adapter</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InputField label="Configuration Name" placeholder="OpenAI Enterprise West" value={name} onChange={(e) => setName(e.target.value)} />
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]">Provider Adapter</span>
              <select
                value={providerType}
                onChange={(e) => setProviderType(e.target.value as any)}
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              >
                <option value="local-mock">AgentSphere Local Gateway (Deterministic)</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="gemini">Google Gemini (OpenAI-compat)</option>
                <option value="openai-compatible">Custom OpenAI-Compatible Endpoint</option>
              </select>
            </label>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InputField label="Default Model" value={defaultModel} onChange={(e) => setDefaultModel(e.target.value)} placeholder="gpt-4o-mini" />
            <InputField label="Custom Base URL (optional)" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.openai.com/v1" />
          </div>
          <div className="mt-4">
            <InputField
              label="API Key (encrypted at rest via AES-256-GCM)"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-..."
            />
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
            Set as default tenant provider
          </label>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowNew(false)}>Cancel</Button>
            <Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending}>Save Provider</Button>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {providers.map((p) => (
          <Card key={p.id} className="p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-[var(--accent)]" />
                <h3 className="font-display text-base font-bold">{p.name}</h3>
              </div>
              <div className="flex items-center gap-2">
                {p.is_default && (
                  <span className="rounded bg-[var(--accent)]/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--accent)]">
                    DEFAULT
                  </span>
                )}
                <StatusBadge status={p.status} />
              </div>
            </div>
            <p className="mt-2 font-mono text-xs text-[var(--muted)]">
              {p.provider_type} • model: <strong className="text-[var(--text)]">{p.default_model}</strong>
            </p>
            <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-3">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--muted)]">
                <Lock className="h-3.5 w-3.5 text-emerald-400" />
                Key: {p.masked_api_key}
              </span>
              <button onClick={() => deleteMutation.mutate(p.id)} className="text-[var(--muted)] hover:text-red-400">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

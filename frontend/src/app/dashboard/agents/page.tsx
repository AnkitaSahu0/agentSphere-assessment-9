'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Play, Plus, Shield, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Button, Card, EmptyState, InputField, PageHeader, StatusBadge } from '@/components/ui/primitives';

export default function AgentsPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState<string>('');
  const [runInput, setRunInput] = useState('');
  const [runResult, setRunResult] = useState<any>(null);
  const [error, setError] = useState('');

  // Create form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [systemPrompt, setSystemPrompt] = useState(
    'You are an enterprise AI assistant. Answer strictly from verified tenant knowledge sources and obey tool allowlists.'
  );
  const [maxSteps, setMaxSteps] = useState(6);
  const [maxCost, setMaxCost] = useState(0.5);
  const [topK, setTopK] = useState(4);
  const [selectedToolIds, setSelectedToolIds] = useState<string[]>([]);

  const { data: agentsData, isLoading } = useQuery({
    queryKey: ['agents'],
    queryFn: () => apiFetch<{ agents: any[] }>('/agents'),
  });
  const { data: toolsData } = useQuery({
    queryKey: ['tools'],
    queryFn: () => apiFetch<{ tools: any[] }>('/tools'),
  });
  const { data: providersData } = useQuery({
    queryKey: ['providers'],
    queryFn: () => apiFetch<{ providers: any[] }>('/providers'),
  });

  const agents = agentsData?.agents || [];
  const tools = toolsData?.tools || [];
  const providers = providersData?.providers || [];

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/agents', {
        method: 'POST',
        body: JSON.stringify({
          name,
          description,
          system_prompt: systemPrompt,
          provider_config_id: providers[0]?.id || null,
          tool_ids: selectedToolIds,
          max_steps: Number(maxSteps),
          max_cost_usd: Number(maxCost),
          retrieval_top_k: Number(topK),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agents'] });
      setShowCreate(false);
      setName('');
      setDescription('');
      setError('');
    },
    onError: (err: any) => setError(err?.message || 'Failed to create agent'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/agents/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['agents'] }),
  });

  const runMutation = useMutation({
    mutationFn: () =>
      apiFetch('/executions', {
        method: 'POST',
        body: JSON.stringify({
          agent_id: selectedAgentId || agents[0]?.id,
          input: runInput,
        }),
      }),
    onSuccess: (data) => {
      setRunResult(data);
      setError('');
      qc.invalidateQueries({ queryKey: ['executions'] });
      qc.invalidateQueries({ queryKey: ['approvals'] });
      qc.invalidateQueries({ queryKey: ['billing'] });
    },
    onError: (err: any) => setError(err?.message || 'Execution failed'),
  });

  const activeAgent = agents.find((a) => a.id === (selectedAgentId || agents[0]?.id));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assessment 01 & 07 • Agent Builder"
        title="Agents & Workflow Console"
        description="Configure bounded AI agents, tool allowlists, retrieval depth, and run interactive executions with full step traces."
        actions={
          <Button onClick={() => setShowCreate((v) => !v)}>
            <Plus className="h-4 w-4" /> {showCreate ? 'Close Builder' : 'New Agent'}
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
          <h2 className="mb-4 font-display text-base font-bold">Configure New Agent</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InputField label="Agent Name" placeholder="Customer Support Triage" value={name} onChange={(e) => setName(e.target.value)} />
            <InputField label="Description" placeholder="Answers ticket SLA queries" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <label className="mt-4 block space-y-1.5">
            <span className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]">System Prompt (v1.0.0)</span>
            <textarea
              rows={3}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
            />
          </label>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <InputField label="Max Steps" type="number" min={1} max={25} value={maxSteps} onChange={(e) => setMaxSteps(Number(e.target.value))} />
            <InputField label="Max Cost ($ USD)" type="number" step="0.1" value={maxCost} onChange={(e) => setMaxCost(Number(e.target.value))} />
            <InputField label="Retrieval Top-K" type="number" min={0} max={20} value={topK} onChange={(e) => setTopK(Number(e.target.value))} />
          </div>

          <div className="mt-4">
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-[var(--muted)]">Tool Allowlist</p>
            <div className="flex flex-wrap gap-2">
              {tools.map((t) => {
                const checked = selectedToolIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setSelectedToolIds((prev) =>
                        checked ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                      )
                    }
                    className={`rounded-md border px-3 py-1.5 font-mono text-xs transition-colors ${
                      checked
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]'
                    }`}
                  >
                    {t.slug} {t.requires_approval ? '(approval gate)' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Saving...' : 'Create Agent'}
            </Button>
          </div>
        </Card>
      )}

      {isLoading ? (
        <Card className="p-8 text-center font-mono text-xs text-[var(--muted)]">Loading agents...</Card>
      ) : agents.length === 0 ? (
        <EmptyState title="No agents yet" description="Create your first bounded AI agent to get started." />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Agent List */}
          <div className="space-y-3 lg:col-span-5">
            {agents.map((ag) => {
              const isSelected = activeAgent?.id === ag.id;
              return (
                <Card
                  key={ag.id}
                  className={`cursor-pointer p-4 transition-colors ${
                    isSelected ? 'border-[var(--accent)]' : 'hover:border-[var(--muted)]'
                  }`}
                >
                  <div onClick={() => setSelectedAgentId(ag.id)} className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Bot className="h-4 w-4 text-[var(--accent)]" />
                        <h3 className="font-display text-sm font-bold">{ag.name}</h3>
                      </div>
                      <StatusBadge status={ag.status} />
                    </div>
                    <p className="text-xs text-[var(--muted)]">{ag.description || 'Configured multi-step workflow agent.'}</p>
                    <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px] text-[var(--muted)]">
                      <span>max_steps={ag.max_steps}</span>
                      <span>•</span>
                      <span>top_k={ag.retrieval_top_k}</span>
                      <span>•</span>
                      <span>{ag.tools?.length || 0} tools</span>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-2.5">
                    <span className="font-mono text-[10px] text-[var(--muted)]">
                      Prompt v{ag.active_prompt?.semver || '1.0.0'}
                    </span>
                    <button
                      onClick={() => deleteMutation.mutate(ag.id)}
                      aria-label={`Delete ${ag.name}`}
                      className="text-xs text-[var(--muted)] hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Interactive Execution Runner & Workflow Steps */}
          <div className="space-y-4 lg:col-span-7">
            {activeAgent && (
              <Card className="p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                  <div>
                    <h2 className="font-display text-base font-bold">{activeAgent.name}</h2>
                    <p className="font-mono text-xs text-[var(--muted)]">
                      Provider: {activeAgent.provider_name || 'Local Gateway'} • Cap: ${Number(activeAgent.max_cost_usd).toFixed(2)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(activeAgent.tools || []).map((t: any) => (
                      <span key={t.id} className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[10px]">
                        <Shield className="h-3 w-3 text-[var(--accent)]" />
                        {t.slug}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Structured Workflow Pipeline */}
                <div className="mb-5">
                  <p className="mb-2 font-mono text-[11px] uppercase tracking-wider text-[var(--muted)]">
                    Workflow Pipeline Steps
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(activeAgent.workflow_steps || []).map((ws: any, idx: number) => (
                      <div key={ws.id || idx} className="rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs">
                        <span className="mr-1.5 font-mono text-[10px] text-[var(--accent)]">0{idx + 1}</span>
                        <span className="font-medium">{ws.title}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Run Prompt Console */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (runInput.trim()) runMutation.mutate();
                  }}
                  className="space-y-3"
                >
                  <label className="block space-y-1.5">
                    <span className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
                      Execute Agent Task
                    </span>
                    <textarea
                      rows={3}
                      placeholder="Ask a compliance question, or enter: 'Urgent: escalate ticket for gateway latency spike' to test the human approval pause..."
                      value={runInput}
                      onChange={(e) => setRunInput(e.target.value)}
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </label>
                  <Button type="submit" disabled={runMutation.isPending || !runInput.trim()}>
                    <Play className="h-4 w-4" />
                    {runMutation.isPending ? 'Executing Workflow...' : 'Run Bounded Execution'}
                  </Button>
                </form>

                {runResult?.execution && (
                  <div className="mt-5 space-y-3 rounded-md border border-[var(--border)] bg-[var(--bg)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge status={runResult.execution.status} />
                      <span className="font-mono text-xs text-[var(--muted)]">
                        {runResult.execution.total_prompt_tokens + runResult.execution.total_completion_tokens} tokens • $
                        {Number(runResult.execution.total_cost_usd).toFixed(6)}
                      </span>
                    </div>
                    {runResult.execution.output_text && (
                      <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--text)]">
                        {runResult.execution.output_text}
                      </pre>
                    )}
                    {runResult.execution.error_message && (
                      <p className="text-xs text-red-400">{runResult.execution.error_message}</p>
                    )}
                    {runResult.execution.status === 'awaiting_approval' && (
                      <p className="text-xs text-amber-400">
                        Paused at Human Approval Gate (Approval ID: {runResult.approvalId}). Visit Human Approvals to approve & resume.
                      </p>
                    )}
                  </div>
                )}
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

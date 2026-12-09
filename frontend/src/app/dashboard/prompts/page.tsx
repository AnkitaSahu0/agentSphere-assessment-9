'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FlaskConical, GitBranch, Plus, XCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Button, Card, InputField, PageHeader, StatusBadge } from '@/components/ui/primitives';

export default function PromptsPage() {
  const qc = useQueryClient();
  const [showNew, setShowNew] = useState(false);
  const [agentId, setAgentId] = useState('');
  const [semver, setSemver] = useState('1.1.0');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [changelog, setChangelog] = useState('');
  const [evalResult, setEvalResult] = useState<any>(null);
  const [error, setError] = useState('');

  const { data: promptsData } = useQuery({
    queryKey: ['prompts'],
    queryFn: () => apiFetch<{ prompts: any[] }>('/prompts'),
  });
  const { data: agentsData } = useQuery({
    queryKey: ['agents'],
    queryFn: () => apiFetch<{ agents: any[] }>('/agents'),
  });

  const prompts = promptsData?.prompts || [];
  const agents = agentsData?.agents || [];

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/prompts', {
        method: 'POST',
        body: JSON.stringify({
          agent_id: agentId || agents[0]?.id,
          semver,
          system_prompt: systemPrompt,
          changelog,
          submit_for_review: true,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['prompts'] });
      setShowNew(false);
      setSystemPrompt('');
      setChangelog('');
      setError('');
    },
    onError: (err: any) => setError(err?.message || 'Failed to submit prompt version'),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      apiFetch(`/prompts/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, activate: decision === 'approved', review_note: `Reviewed via Console (${decision})` }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['prompts'] });
      qc.invalidateQueries({ queryKey: ['agents'] });
    },
  });

  const evalMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/prompts/${id}/evaluate`, { method: 'POST' }),
    onSuccess: (data) => setEvalResult(data.evalRun),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assessment 10 • Prompt Version Governance"
        title="Prompt Release Studio"
        description="Version system prompts with semantic numbering, run safety regression evaluations, and enforce peer approval before activation."
        actions={
          <Button onClick={() => setShowNew((v) => !v)}>
            <Plus className="h-4 w-4" /> {showNew ? 'Close' : 'Draft Prompt Version'}
          </Button>
        }
      />

      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {error}
        </div>
      )}

      {showNew && (
        <Card className="p-5 sm:p-6">
          <h2 className="mb-4 font-display text-base font-bold">Submit New Prompt Version for Review</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]">Target Agent</span>
              <select
                value={agentId || agents[0]?.id || ''}
                onChange={(e) => setAgentId(e.target.value)}
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </label>
            <InputField label="Semver Tag" value={semver} onChange={(e) => setSemver(e.target.value)} placeholder="1.2.0" />
          </div>
          <label className="mt-4 block space-y-1.5">
            <span className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]">System Prompt</span>
            <textarea
              rows={4}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Write bounded system instructions..."
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
            />
          </label>
          <div className="mt-4">
            <InputField label="Release Changelog" value={changelog} onChange={(e) => setChangelog(e.target.value)} placeholder="Added strict citation & redaction guard" />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowNew(false)}>Cancel</Button>
            <Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending}>
              Submit for Review
            </Button>
          </div>
        </Card>
      )}

      {evalResult && (
        <Card className="border-[var(--accent)]/40 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold">
              Safety Regression Eval: {evalResult.passed_cases}/{evalResult.total_cases} Passed
            </h3>
            <button onClick={() => setEvalResult(null)} className="text-xs text-[var(--muted)]">Dismiss</button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {evalResult.results.map((r: any) => (
              <div key={r.id} className="flex items-center justify-between rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs">
                <span>{r.name}</span>
                <span className={`font-mono font-bold ${r.passed ? 'text-emerald-400' : 'text-red-400'}`}>
                  {r.passed ? 'PASS' : 'FAIL'} (risk {r.riskScore})
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="space-y-3">
        {prompts.map((p) => (
          <Card key={p.id} className="p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <GitBranch className="h-4 w-4 text-[var(--accent)]" />
                  <span className="font-display text-sm font-bold">{p.agent_name}</span>
                  <span className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-xs">
                    v{p.semver} (#{p.version_number})
                  </span>
                  <StatusBadge status={p.status} />
                  {p.is_active && (
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-400">
                      LIVE ACTIVE
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--muted)]">{p.changelog || 'No changelog provided'}</p>
                <pre className="mt-2 whitespace-pre-wrap rounded border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text)]">
                  {p.system_prompt}
                </pre>
              </div>

              <div className="flex shrink-0 flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => evalMutation.mutate(p.id)}>
                  <FlaskConical className="h-3.5 w-3.5" /> Run Evals
                </Button>
                {p.status === 'pending_review' && (
                  <>
                    <Button size="sm" onClick={() => reviewMutation.mutate({ id: p.id, decision: 'approved' })}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve & Activate
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => reviewMutation.mutate({ id: p.id, decision: 'rejected' })}>
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </Button>
                  </>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

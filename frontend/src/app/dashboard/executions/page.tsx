'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Ban, ChevronRight } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Button, Card, PageHeader, StatusBadge } from '@/components/ui/primitives';

export default function ExecutionsPage() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('');

  const { data } = useQuery({
    queryKey: ['executions', statusFilter],
    queryFn: () =>
      apiFetch<{ executions: any[] }>(
        `/executions?limit=40${statusFilter ? `&status=${encodeURIComponent(statusFilter)}` : ''}`
      ),
  });
  const executions = data?.executions || [];

  const activeId = selectedId || executions[0]?.id || null;
  const { data: detailData } = useQuery({
    queryKey: ['execution-detail', activeId],
    queryFn: () => apiFetch<{ execution: any; steps: any[] }>(`/executions/${activeId}`),
    enabled: Boolean(activeId),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/executions/${id}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['executions'] });
      qc.invalidateQueries({ queryKey: ['execution-detail', activeId] });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assessment 07 • Orchestration Telemetry"
        title="Execution Traces"
        description="Inspect step-by-step agent execution lifecycles, retrieval hits, tool arguments, latency, and token consumption."
        actions={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)]"
          >
            <option value="">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="awaiting_approval">Awaiting Approval</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
            <option value="budget_exceeded">Budget Exceeded</option>
          </select>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-2.5 lg:col-span-5">
          {executions.map((ex) => (
            <Card
              key={ex.id}
              className={`cursor-pointer p-4 transition-colors ${
                activeId === ex.id ? 'border-[var(--accent)]' : 'hover:border-[var(--muted)]'
              }`}
            >
              <div onClick={() => setSelectedId(ex.id)} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold">{ex.agent_name}</span>
                  <StatusBadge status={ex.status} />
                </div>
                <p className="line-clamp-2 text-xs text-[var(--muted)]">{ex.input_text}</p>
                <div className="flex items-center justify-between pt-1 font-mono text-[11px] text-[var(--muted)]">
                  <span>{Number(ex.total_prompt_tokens) + Number(ex.total_completion_tokens)} tok • ${Number(ex.total_cost_usd).toFixed(5)}</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </div>
              </div>
            </Card>
          ))}
        </div>

        <div className="lg:col-span-7">
          {detailData?.execution ? (
            <Card className="p-5">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-[var(--accent)]" />
                    <h2 className="font-display text-base font-bold">{detailData.execution.agent_name}</h2>
                    <StatusBadge status={detailData.execution.status} />
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-[var(--muted)]">
                    {detailData.execution.id} • correlation {detailData.execution.correlation_id}
                  </p>
                </div>
                {['running', 'awaiting_approval', 'queued'].includes(detailData.execution.status) && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => cancelMutation.mutate(detailData.execution.id)}
                  >
                    <Ban className="h-3.5 w-3.5" /> Cancel Run
                  </Button>
                )}
              </div>

              <div className="mb-4 rounded border border-[var(--border)] bg-[var(--bg)] p-3">
                <p className="font-mono text-[10px] uppercase text-[var(--muted)]">User Input</p>
                <p className="mt-1 text-sm">{detailData.execution.input_text}</p>
              </div>

              {detailData.execution.output_text && (
                <div className="mb-4 rounded border border-emerald-500/30 bg-emerald-500/5 p-3">
                  <p className="font-mono text-[10px] uppercase text-emerald-400">Final Output</p>
                  <pre className="mt-1 whitespace-pre-wrap font-sans text-sm">{detailData.execution.output_text}</pre>
                </div>
              )}

              {detailData.execution.error_message && (
                <div className="mb-4 rounded border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400">
                  {detailData.execution.error_message}
                </div>
              )}

              <p className="mb-2.5 font-mono text-[11px] uppercase tracking-wider text-[var(--muted)]">
                Step Trace ({detailData.steps.length} steps)
              </p>
              <div className="space-y-2.5">
                {detailData.steps.map((st) => (
                  <div key={st.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold">
                        #{st.step_index} • {st.step_type}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-[var(--muted)]">{st.latency_ms}ms</span>
                        <StatusBadge status={st.status} />
                      </div>
                    </div>
                    <pre className="mt-2 overflow-x-auto font-mono text-[11px] text-[var(--muted)]">
                      {JSON.stringify({ input: st.input_payload, output: st.output_payload }, null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            </Card>
          ) : (
            <Card className="p-8 text-center text-sm text-[var(--muted)]">
              Select an execution trace to inspect step payloads.
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

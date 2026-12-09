'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, UserCheck, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Button, Card, EmptyState, PageHeader, StatusBadge } from '@/components/ui/primitives';

export default function ApprovalsPage() {
  const qc = useQueryClient();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  const { data } = useQuery({
    queryKey: ['approvals'],
    queryFn: () => apiFetch<{ approvals: any[] }>('/approvals'),
  });
  const approvals = data?.approvals || [];

  const decideMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      apiFetch(`/approvals/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, decision_note: notes[id] || '' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['approvals'] });
      qc.invalidateQueries({ queryKey: ['executions'] });
      setError('');
    },
    onError: (err: any) => setError(err?.message || 'Approval decision failed'),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assessment 07 • Human-in-the-Loop Governance"
        title="Human Approval Queue"
        description="Review paused agent tool invocations, verify arguments, and approve or reject execution resumption."
      />

      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {error}
        </div>
      )}

      {approvals.length === 0 ? (
        <EmptyState
          title="No approval requests"
          description="When an agent invokes a tool marked requires_approval=true, it will pause here for operator review."
        />
      ) : (
        <div className="space-y-4">
          {approvals.map((apr) => (
            <Card key={apr.id} className="p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <UserCheck className="h-4 w-4 text-[var(--accent)]" />
                    <span className="font-display text-base font-bold">{apr.action_summary}</span>
                    <StatusBadge status={apr.status} />
                  </div>
                  <p className="text-xs text-[var(--muted)]">
                    Agent: <strong className="text-[var(--text)]">{apr.agent_name}</strong> • Triggered input: &ldquo;{apr.input_text}&rdquo;
                  </p>
                  <pre className="overflow-x-auto rounded border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text)]">
                    {JSON.stringify(apr.tool_arguments, null, 2)}
                  </pre>
                  {apr.decision_note && (
                    <p className="font-mono text-xs text-[var(--muted)]">Decision note: {apr.decision_note}</p>
                  )}
                </div>

                {apr.status === 'pending' && (
                  <div className="flex w-full flex-col gap-2.5 lg:w-72 shrink-0">
                    <input
                      type="text"
                      placeholder="Reviewer audit note (optional)"
                      value={notes[apr.id] || ''}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [apr.id]: e.target.value }))}
                      className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]"
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        className="flex-1"
                        disabled={decideMutation.isPending}
                        onClick={() => decideMutation.mutate({ id: apr.id, decision: 'approved' })}
                      >
                        <Check className="h-3.5 w-3.5" /> Approve & Resume
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        className="flex-1"
                        disabled={decideMutation.isPending}
                        onClick={() => decideMutation.mutate({ id: apr.id, decision: 'rejected' })}
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

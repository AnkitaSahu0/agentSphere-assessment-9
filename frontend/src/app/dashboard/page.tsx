'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowRight, Bot, Database, DollarSign, ShieldCheck, UserCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/AuthContext';
import { Card, PageHeader, StatusBadge } from '@/components/ui/primitives';

export default function DashboardOverviewPage() {
  const { session } = useAuth();

  const { data: agentsData } = useQuery({
    queryKey: ['agents'],
    queryFn: () => apiFetch<{ agents: any[] }>('/agents'),
  });
  const { data: execData } = useQuery({
    queryKey: ['executions'],
    queryFn: () => apiFetch<{ executions: any[] }>('/executions?limit=8'),
  });
  const { data: approvalsData } = useQuery({
    queryKey: ['approvals'],
    queryFn: () => apiFetch<{ approvals: any[] }>('/approvals?status=pending'),
  });
  const { data: docsData } = useQuery({
    queryKey: ['knowledge'],
    queryFn: () => apiFetch<{ documents: any[] }>('/knowledge'),
  });
  const { data: billingData } = useQuery({
    queryKey: ['billing'],
    queryFn: () => apiFetch<any>('/billing/summary'),
  });

  const agents = agentsData?.agents || [];
  const executions = execData?.executions || [];
  const pendingApprovals = approvalsData?.approvals || [];
  const docs = docsData?.documents || [];
  const quota = billingData?.quota;

  const tokenPct = quota
    ? Math.min(100, Math.round((quota.usedTokens / Math.max(1, quota.tokenLimit)) * 100))
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Control Plane Overview"
        title={session?.tenant.name || 'Workspace'}
        description="Real-time telemetry across configured agents, tenant-isolated knowledge, human approval gates, and metered spend."
        actions={
          <Link
            href="/dashboard/agents"
            className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            Run or Build Agent <ArrowRight className="h-4 w-4" />
          </Link>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-[var(--muted)]">
            <span className="font-mono uppercase">Active Agents</span>
            <Bot className="h-4 w-4 text-[var(--accent)]" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold">{agents.length}</p>
          <p className="mt-1 text-xs text-[var(--muted)]">Bounded workflow pipelines</p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-[var(--muted)]">
            <span className="font-mono uppercase">Knowledge Docs</span>
            <Database className="h-4 w-4 text-[var(--accent)]" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold">{docs.length}</p>
          <p className="mt-1 text-xs text-[var(--muted)]">Tenant-isolated vector index</p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-[var(--muted)]">
            <span className="font-mono uppercase">Pending Approvals</span>
            <UserCheck className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold">{pendingApprovals.length}</p>
          <Link href="/dashboard/approvals" className="mt-1 inline-block text-xs text-[var(--accent)] hover:underline">
            Review approval queue →
          </Link>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-[var(--muted)]">
            <span className="font-mono uppercase">Monthly Token Usage</span>
            <DollarSign className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold">
            {quota ? quota.usedTokens.toLocaleString() : '—'}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg)]">
            <div className="h-full bg-[var(--accent)]" style={{ width: `${tokenPct}%` }} />
          </div>
          <p className="mt-1 font-mono text-[11px] text-[var(--muted)]">
            {quota ? `${tokenPct}% of ${quota.tokenLimit.toLocaleString()} limit` : 'Loading quota...'}
          </p>
        </Card>
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="overflow-hidden lg:col-span-8">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[var(--accent)]" />
              <h2 className="font-display text-sm font-bold uppercase tracking-wider">Recent Executions</h2>
            </div>
            <Link href="/dashboard/executions" className="font-mono text-xs text-[var(--accent)] hover:underline">
              All traces →
            </Link>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {executions.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-[var(--muted)]">No executions recorded yet.</p>
            ) : (
              executions.map((ex) => (
                <div key={ex.id} className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-semibold">{ex.agent_name}</span>
                      <StatusBadge status={ex.status} />
                    </div>
                    <p className="mt-1 truncate text-xs text-[var(--muted)]">{ex.input_text}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 font-mono text-xs text-[var(--muted)]">
                    <span>{Number(ex.total_prompt_tokens) + Number(ex.total_completion_tokens)} tok</span>
                    <span>${Number(ex.total_cost_usd).toFixed(5)}</span>
                    <span>{ex.duration_ms ?? 0}ms</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="overflow-hidden lg:col-span-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <h2 className="font-display text-sm font-bold uppercase tracking-wider">Approval Queue</h2>
            </div>
            <Link href="/dashboard/approvals" className="font-mono text-xs text-[var(--accent)] hover:underline">
              Manage →
            </Link>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {pendingApprovals.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-[var(--muted)]">
                No pending human approvals.
              </p>
            ) : (
              pendingApprovals.map((apr) => (
                <div key={apr.id} className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-bold">{apr.agent_name}</span>
                    <StatusBadge status={apr.status} />
                  </div>
                  <p className="text-xs text-[var(--muted)]">{apr.action_summary}</p>
                  <Link
                    href="/dashboard/approvals"
                    className="inline-flex items-center gap-1 font-mono text-xs text-[var(--accent)] hover:underline"
                  >
                    Inspect & Decide →
                  </Link>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

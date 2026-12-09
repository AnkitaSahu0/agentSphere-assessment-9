'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CreditCard, Receipt } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Button, Card, PageHeader, StatusBadge } from '@/components/ui/primitives';

export default function BillingPage() {
  const qc = useQueryClient();
  const [error, setError] = useState('');

  const { data } = useQuery({
    queryKey: ['billing'],
    queryFn: () => apiFetch<any>('/billing/summary'),
  });

  const planMutation = useMutation({
    mutationFn: (plan_code: 'starter' | 'growth' | 'enterprise') =>
      apiFetch('/billing/plan', { method: 'POST', body: JSON.stringify({ plan_code }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['billing'] });
      setError('');
    },
    onError: (err: any) => setError(err?.message || 'Unable to switch plan'),
  });

  const quota = data?.quota;
  const subscription = data?.subscription;
  const invoice = data?.currentInvoice;
  const plans = data?.plans || [];
  const usageByModel = data?.usageByModel || [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assessment 02 & 14 • Usage Limits & Billing Simulation"
        title="Quotas, Usage Metering & Billing"
        description="Monitor monthly token and USD spend ceilings, inspect per-model consumption, and simulate subscription upgrades."
      />

      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* Current Period Snapshot */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="p-5">
          <p className="font-mono text-xs uppercase text-[var(--muted)]">Active Plan</p>
          <p className="mt-2 font-display text-2xl font-bold">{subscription?.plan_name || '—'}</p>
          <p className="mt-1 font-mono text-xs text-[var(--muted)]">
            Base: ${Number(subscription?.monthly_base_usd || 0).toFixed(2)} / mo
          </p>
        </Card>

        <Card className="p-5">
          <p className="font-mono text-xs uppercase text-[var(--muted)]">Token Quota Utilization</p>
          <p className="mt-2 font-display text-2xl font-bold">
            {quota ? `${quota.usedTokens.toLocaleString()} / ${quota.tokenLimit.toLocaleString()}` : '—'}
          </p>
          <p className="mt-1 font-mono text-xs text-[var(--muted)]">
            Spend: ${quota ? quota.usedSpendUsd.toFixed(4) : '0.0000'} / ${quota ? quota.spendLimitUsd.toFixed(2) : '0.00'}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-xs uppercase text-[var(--muted)]">Simulated Invoice ({data?.period})</p>
            <Receipt className="h-4 w-4 text-[var(--accent)]" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold">
            ${invoice ? Number(invoice.total_amount_usd).toFixed(4) : '0.0000'}
          </p>
          <p className="mt-1 font-mono text-xs text-[var(--muted)]">
            Status: {invoice?.status || 'simulated_open'}
          </p>
        </Card>
      </div>

      {/* Model Breakdown */}
      <Card className="overflow-hidden">
        <div className="border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider">Metered Consumption by Model</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border)] bg-[var(--bg)] font-mono text-[11px] uppercase text-[var(--muted)]">
              <tr>
                <th className="px-5 py-3">Provider</th>
                <th className="px-5 py-3">Model</th>
                <th className="px-5 py-3">Calls</th>
                <th className="px-5 py-3">Tokens</th>
                <th className="px-5 py-3">Metered Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {usageByModel.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-6 text-center text-xs text-[var(--muted)]">
                    No model calls metered in the current billing period yet.
                  </td>
                </tr>
              ) : (
                usageByModel.map((row: any, i: number) => (
                  <tr key={i}>
                    <td className="px-5 py-3 font-mono text-xs">{row.provider_type}</td>
                    <td className="px-5 py-3 font-mono text-xs font-semibold">{row.model}</td>
                    <td className="px-5 py-3 font-mono text-xs">{row.call_count}</td>
                    <td className="px-5 py-3 font-mono text-xs">{Number(row.total_tokens).toLocaleString()}</td>
                    <td className="px-5 py-3 font-mono text-xs">${Number(row.total_cost_usd).toFixed(6)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Plan Switcher */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {plans.map((p: any) => {
          const isCurrent = subscription?.plan_code === p.code;
          return (
            <Card key={p.code} className={`flex flex-col justify-between p-5 ${isCurrent ? 'border-[var(--accent)]' : ''}`}>
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold">{p.name}</h3>
                  {isCurrent && <StatusBadge status="active" />}
                </div>
                <p className="mt-2 font-display text-3xl font-bold">
                  ${p.monthlyBaseUsd}
                  <span className="text-xs font-normal text-[var(--muted)]"> / mo</span>
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-[var(--muted)]">
                  <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-[var(--accent)]" /> {p.monthlyTokenLimit.toLocaleString()} tokens/mo</li>
                  <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-[var(--accent)]" /> ${p.monthlySpendLimitUsd} spend cap</li>
                  <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-[var(--accent)]" /> {p.maxConcurrentExecutions} concurrent runs</li>
                </ul>
              </div>
              <Button
                className="mt-5 w-full"
                variant={isCurrent ? 'secondary' : 'primary'}
                disabled={isCurrent || planMutation.isPending}
                onClick={() => planMutation.mutate(p.code)}
              >
                <CreditCard className="h-4 w-4" />
                {isCurrent ? 'Current Plan' : `Switch to ${p.code}`}
              </Button>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

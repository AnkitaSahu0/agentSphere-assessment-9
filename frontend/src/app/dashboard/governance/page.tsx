'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, ShieldAlert, Trash2, Users } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Button, Card, InputField, PageHeader, StatusBadge } from '@/components/ui/primitives';

const ROLES = ['org_owner', 'ai_builder', 'workflow_operator', 'auditor', 'platform_admin'] as const;

export default function GovernancePage() {
  const qc = useQueryClient();
  const [error, setError] = useState('');
  const [createdKeyRaw, setCreatedKeyRaw] = useState<string | null>(null);
  const [keyName, setKeyName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberPassword, setMemberPassword] = useState('');
  const [memberRole, setMemberRole] = useState<(typeof ROLES)[number]>('ai_builder');
  const [incidentResult, setIncidentResult] = useState<any>(null);

  const { data: membersData } = useQuery({
    queryKey: ['members'],
    queryFn: () => apiFetch<{ members: any[] }>('/tenants/members'),
  });
  const { data: keysData } = useQuery({
    queryKey: ['api-keys'],
    queryFn: () => apiFetch<{ apiKeys: any[] }>('/tenants/api-keys'),
  });
  const { data: auditData } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => apiFetch<{ logs: any[] }>('/audit?limit=30'),
  });

  const addMemberMutation = useMutation({
    mutationFn: () =>
      apiFetch('/tenants/members', {
        method: 'POST',
        body: JSON.stringify({
          email: memberEmail,
          fullName: memberName,
          password: memberPassword,
          role: memberRole,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['members'] });
      qc.invalidateQueries({ queryKey: ['audit-logs'] });
      setMemberEmail('');
      setMemberName('');
      setMemberPassword('');
      setError('');
    },
    onError: (err: any) => setError(err?.message || 'Failed to add member'),
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) =>
      apiFetch(`/tenants/members/${userId}`, { method: 'PATCH', body: JSON.stringify({ role }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['members'] }),
    onError: (err: any) => setError(err?.message || 'Role update failed'),
  });

  const createKeyMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ rawKey: string }>('/tenants/api-keys', {
        method: 'POST',
        body: JSON.stringify({
          name: keyName,
          scopes: ['agents:read', 'executions:read', 'executions:run'],
          expiresInDays: 90,
        }),
      }),
    onSuccess: (res) => {
      setCreatedKeyRaw(res.rawKey);
      setKeyName('');
      qc.invalidateQueries({ queryKey: ['api-keys'] });
      setError('');
    },
    onError: (err: any) => setError(err?.message || 'API key creation failed'),
  });

  const revokeKeyMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/tenants/api-keys/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['api-keys'] }),
  });

  const incidentMutation = useMutation({
    mutationFn: (scenario: string) =>
      apiFetch('/audit/simulate-incident', {
        method: 'POST',
        body: JSON.stringify({ scenario }),
      }),
    onSuccess: (res) => {
      setIncidentResult(res);
      qc.invalidateQueries({ queryKey: ['audit-logs'] });
      qc.invalidateQueries({ queryKey: ['executions'] });
    },
    onError: (err: any) => setError(err?.message || 'Incident simulation blocked'),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assessment 04, 12 & 15 • Governance, RBAC & Incident Drills"
        title="Tenant Security, RBAC & Audit Trail"
        description="Manage organization members across the 5 platform roles, issue scoped API keys, simulate security incidents, and review immutable audit logs."
      />

      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* Incident Simulation Console (Assessment 15) */}
      <Card className="p-5">
        <div className="mb-3 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-[var(--accent)]" />
          <h2 className="font-display text-base font-bold">AI Incident Simulation & Containment Drills</h2>
        </div>
        <p className="mb-4 text-xs text-[var(--muted)]">
          Verify runtime safeguards against cross-tenant retrieval probes, runaway loops, provider outages, and unauthorized tool escalation.
        </p>
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'cross_tenant_probe', label: 'Cross-Tenant Retrieval Probe' },
            { id: 'runaway_agent_loop', label: 'Runaway Agent Loop' },
            { id: 'provider_outage', label: 'Provider 503 Outage Fallback' },
            { id: 'unauthorized_tool', label: 'Injection & Unauthorized Tool' },
            { id: 'token_cost_spike', label: 'Malformed / Spike Guard' },
          ].map((s) => (
            <Button
              key={s.id}
              size="sm"
              variant="secondary"
              disabled={incidentMutation.isPending}
              onClick={() => incidentMutation.mutate(s.id)}
            >
              {s.label}
            </Button>
          ))}
        </div>
        {incidentResult && (
          <div className="mt-4 rounded border border-emerald-500/30 bg-emerald-500/5 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold uppercase text-[var(--text)]">
                Scenario: {incidentResult.scenario}
              </span>
              <StatusBadge status={incidentResult.contained ? 'contained' : 'failed'} />
            </div>
            <p className="mt-1.5 text-xs text-[var(--text)]">{incidentResult.summary}</p>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Members & RBAC */}
        <Card className="p-5 lg:col-span-6">
          <h2 className="mb-4 flex items-center gap-2 font-display text-base font-bold">
            <Users className="h-4 w-4 text-[var(--accent)]" /> Organization Members & Roles
          </h2>
          <div className="mb-5 space-y-2">
            {(membersData?.members || []).map((m) => (
              <div key={m.id} className="flex flex-col gap-2 rounded border border-[var(--border)] bg-[var(--bg)] p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{m.full_name}</p>
                  <p className="truncate font-mono text-xs text-[var(--muted)]">{m.email}</p>
                </div>
                <select
                  value={m.role}
                  onChange={(e) => updateRoleMutation.mutate({ userId: m.user_id, role: e.target.value })}
                  className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 font-mono text-xs text-[var(--text)]"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="border-t border-[var(--border)] pt-4">
            <p className="mb-3 font-mono text-xs uppercase text-[var(--muted)]">Provision Team Member</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <InputField label="Full Name" value={memberName} onChange={(e) => setMemberName(e.target.value)} placeholder="Sam Rivera" />
              <InputField label="Email" type="email" value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} placeholder="sam@org.com" />
              <InputField label="Initial Password" type="password" value={memberPassword} onChange={(e) => setMemberPassword(e.target.value)} placeholder="Min 8 chars" />
              <label className="block space-y-1.5">
                <span className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]">Role</span>
                <select
                  value={memberRole}
                  onChange={(e) => setMemberRole(e.target.value as any)}
                  className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </label>
            </div>
            <Button
              size="sm"
              className="mt-3"
              disabled={addMemberMutation.isPending}
              onClick={() => addMemberMutation.mutate()}
            >
              <Plus className="h-3.5 w-3.5" /> Add Member
            </Button>
          </div>
        </Card>

        {/* Scoped API Keys */}
        <Card className="p-5 lg:col-span-6">
          <h2 className="mb-4 flex items-center gap-2 font-display text-base font-bold">
            <KeyRound className="h-4 w-4 text-[var(--accent)]" /> Scoped Service API Keys
          </h2>
          <div className="mb-4 flex gap-2">
            <input
              type="text"
              placeholder="Key name (e.g., CI-Runner)"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              className="flex-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
            />
            <Button size="sm" disabled={!keyName.trim() || createKeyMutation.isPending} onClick={() => createKeyMutation.mutate()}>
              Issue Key
            </Button>
          </div>

          {createdKeyRaw && (
            <div className="mb-4 rounded border border-amber-500/40 bg-amber-500/10 p-3">
              <p className="font-mono text-[11px] font-bold text-amber-400">COPY KEY NOW (SHOWN ONCE):</p>
              <code className="mt-1 block break-all font-mono text-xs text-[var(--text)]">{createdKeyRaw}</code>
            </div>
          )}

          <div className="space-y-2">
            {(keysData?.apiKeys || []).map((k) => (
              <div key={k.id} className="flex items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--bg)] p-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{k.name}</span>
                    {k.revoked_at ? <StatusBadge status="revoked" /> : <StatusBadge status="active" />}
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-[var(--muted)]">
                    {k.key_prefix}... • scopes: {(k.scopes || []).join(', ')}
                  </p>
                </div>
                {!k.revoked_at && (
                  <button onClick={() => revokeKeyMutation.mutate(k.id)} className="text-[var(--muted)] hover:text-red-400">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Audit Trail */}
      <Card className="overflow-hidden">
        <div className="border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider">Immutable Audit Log</h2>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {(auditData?.logs || []).map((log) => (
            <div key={log.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <span className="font-mono text-xs font-semibold text-[var(--accent)]">{log.action}</span>
                <span className="mx-2 text-xs text-[var(--muted)]">•</span>
                <span className="text-xs text-[var(--text)]">{log.actor_email || 'system'}</span>
                <span className="ml-2 font-mono text-[11px] text-[var(--muted)]">({log.actor_role || 'system'})</span>
              </div>
              <div className="font-mono text-[11px] text-[var(--muted)]">
                {log.resource_type}:{log.resource_id || '-'} • {new Date(log.created_at).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

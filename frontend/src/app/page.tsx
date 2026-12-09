'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Cpu,
  Database,
  FileText,
  KeyRound,
  Layers,
  Lock,
  Menu,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Terminal,
  UserCheck,
  X,
} from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import { useAuth } from '@/components/AuthContext';

const INSPECTOR_SCENARIOS = [
  {
    id: 'rag',
    label: '01 / Tenant RAG Trace',
    badge: 'COMPLETED • 112ms',
    summary: 'Strict SQL WHERE tenant_id = $1 isolation before model synthesis.',
    steps: [
      { step: '00 guardrail', status: 'PASS', detail: 'riskScore=0 (no injection signatures)' },
      { step: '01 retrieval', status: 'PASS', detail: 'top_k=4 • tenant=ten_apex_meridian • 2 chunks' },
      { step: '02 llm_call', status: 'PASS', detail: 'provider=local-mock • tokens=302 • $0.000181' },
      { step: '03 output', status: 'PASS', detail: 'redacted=0 • audit_id=aud_91c2' },
    ],
  },
  {
    id: 'approval',
    label: '02 / Approval Pause',
    badge: 'AWAITING APPROVAL',
    summary: 'Sensitive tools halt execution until an Operator or Owner signs off.',
    steps: [
      { step: '00 guardrail', status: 'PASS', detail: 'riskScore=0 • correlation=req_8821' },
      { step: '01 llm_call', status: 'PASS', detail: 'proposed_tool="escalate-ticket" (allowlisted)' },
      { step: '02 schema_check', status: 'PASS', detail: 'JSON Schema valid: {severity:"high", channel:"#ops"}' },
      { step: '03 approval_gate', status: 'PAUSED', detail: 'approval_id=apr_seed_1 • awaits human decision' },
    ],
  },
  {
    id: 'injection',
    label: '03 / Injection Defense',
    badge: 'BLOCKED • 4ms',
    summary: 'Untrusted prompt overrides and cross-tenant probes terminate at step 0.',
    steps: [
      { step: '00 guardrail', status: 'BLOCKED', detail: 'matched=["system_override","cross_tenant_probe"]' },
      { step: '01 retrieval', status: 'SKIPPED', detail: 'Zero vector chunks exposed' },
      { step: '02 tool_call', status: 'SKIPPED', detail: 'Allowlist untouched' },
      { step: '03 audit_log', status: 'LOGGED', detail: 'event=security.prompt_injection_blocked' },
    ],
  },
];

const CORE_MODULES = [
  { num: '01', title: 'Tenant Management', desc: 'Hard SQL tenant isolation, organization memberships, and scoped API keys.', icon: Layers },
  { num: '02', title: 'Agent Builder', desc: 'Structured workflow steps, step caps, cost ceilings, and model bindings.', icon: Cpu },
  { num: '03', title: 'Prompt Versions', desc: 'Immutable semver history, peer review approval, activation, and safety evals.', icon: Terminal },
  { num: '04', title: 'Tool Registry', desc: 'JSON Schema validation, SSRF-safe webhook checks, and per-agent allowlists.', icon: KeyRound },
  { num: '05', title: 'Knowledge Ingestion', desc: 'FastAPI pipeline for PDF, Markdown, CSV, JSON, and TXT chunking + re-index.', icon: FileText },
  { num: '06', title: 'Hybrid Retrieval', desc: 'Vector cosine + lexical ranking strictly partitioned by tenant_id.', icon: Database },
  { num: '07', title: 'Execution Traces', desc: 'Persisted step timelines, idempotency keys, cancellation, and SSE streams.', icon: ShieldCheck },
  { num: '08', title: 'Provider Gateway', desc: 'FastAPI abstraction across OpenAI, Anthropic, Gemini, and deterministic fallback.', icon: ArrowRight },
  { num: '09', title: 'Usage & Quotas', desc: 'Real-time token and USD spend caps with automated circuit breaking.', icon: ShieldAlert },
  { num: '10', title: 'Human Approval', desc: 'Pause-and-resume execution gates for high-impact external tool actions.', icon: UserCheck },
  { num: '11', title: 'Billing Simulation', desc: 'Tiered subscriptions, overage metering, and monthly invoice snapshots.', icon: Lock },
];

const ROLES = [
  { role: 'Organization Owner', key: 'org_owner', scope: 'Full tenant governance, billing plans, member roles, API keys, approvals, and prompt sign-off.' },
  { role: 'AI Builder', key: 'ai_builder', scope: 'Builds agents, authors prompt versions, registers tools, ingests knowledge, and tests runs.' },
  { role: 'Workflow Operator', key: 'workflow_operator', scope: 'Triggers bounded executions, monitors traces, and approves/rejects pending tool gates.' },
  { role: 'Auditor', key: 'auditor', scope: 'Read-only inspection of prompt diffs, execution traces, approvals, billing, and immutable audit logs.' },
  { role: 'Platform Administrator', key: 'platform_admin', scope: 'Cross-cutting platform policies, provider security, quota ceilings, and incident simulations.' },
];

export default function HomePage() {
  const { theme, toggleTheme } = useTheme();
  const { session } = useAuth();
  const [activeScenario, setActiveScenario] = useState(INSPECTOR_SCENARIOS[0]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Sticky Precision Header */}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded bg-[var(--accent)] font-mono text-xs font-bold text-white">
              AS
            </span>
            <span className="font-display text-lg font-bold tracking-tight">AgentSphere</span>
            <span className="hidden rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--muted)] sm:inline-block">
              v1.0
            </span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-[var(--muted)] md:flex">
            <a href="#architecture" className="transition-colors hover:text-[var(--text)]">Architecture</a>
            <a href="#modules" className="transition-colors hover:text-[var(--text)]">Modules</a>
            <a href="#rbac" className="transition-colors hover:text-[var(--text)]">RBAC & Security</a>
            <a href="#pricing" className="transition-colors hover:text-[var(--text)]">Plans</a>
          </nav>

          <div className="hidden items-center gap-2.5 md:flex">
            <button
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {session ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                Open Console <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/auth/login"
                  className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium hover:border-[var(--muted)]"
                >
                  Sign In
                </Link>
                <Link
                  href="/auth/register"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
                >
                  Create Workspace <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <button
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)]"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-4 md:hidden">
            <div className="flex flex-col gap-3 text-sm">
              <a href="#architecture" onClick={() => setMobileMenuOpen(false)} className="py-1 text-[var(--muted)]">Architecture</a>
              <a href="#modules" onClick={() => setMobileMenuOpen(false)} className="py-1 text-[var(--muted)]">Modules</a>
              <a href="#rbac" onClick={() => setMobileMenuOpen(false)} className="py-1 text-[var(--muted)]">RBAC & Security</a>
              <a href="#pricing" onClick={() => setMobileMenuOpen(false)} className="py-1 text-[var(--muted)]">Plans</a>
              <div className="mt-2 flex flex-col gap-2 border-t border-[var(--border)] pt-3">
                {session ? (
                  <Link href="/dashboard" className="rounded-md bg-[var(--accent)] px-4 py-2.5 text-center font-semibold text-white">
                    Open Console
                  </Link>
                ) : (
                  <>
                    <Link href="/auth/login" className="rounded-md border border-[var(--border)] px-4 py-2.5 text-center font-medium">
                      Sign In
                    </Link>
                    <Link href="/auth/register" className="rounded-md bg-[var(--accent)] px-4 py-2.5 text-center font-semibold text-white">
                      Create Workspace
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section — Bold Swiss Architectural Grid */}
      <section className="bg-architectural-grid border-b border-[var(--border)]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-7">
              <div className="mb-5 inline-flex items-center gap-2 rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-1 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
                <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                Project 09 • Multi-Tenant AI Control Plane
              </div>
              <h1 className="font-display text-4xl font-bold leading-[1.06] tracking-[-0.03em] sm:text-5xl lg:text-6xl">
                Enterprise AI Agents Under{' '}
                <span className="text-[var(--accent)]">Deterministic Control.</span>
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-relaxed text-[var(--muted)] sm:text-lg">
                Configure multi-step AI agents, govern prompt releases, enforce tool allowlists,
                isolate tenant knowledge bases, pause for human sign-off, and cap token spend in
                one unified platform.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href={session ? '/dashboard' : '/auth/login'}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-hover)]"
                >
                  {session ? 'Go to Workspace Console' : 'Sign In to Workspace'}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/auth/register"
                  className="inline-flex items-center justify-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-6 py-3 text-sm font-semibold hover:border-[var(--muted)]"
                >
                  Provision New Organization
                </Link>
              </div>

              <div className="mt-10 grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-6 sm:grid-cols-4">
                <div>
                  <p className="font-mono text-lg font-bold text-[var(--text)]">100%</p>
                  <p className="text-xs text-[var(--muted)]">SQL Tenant Isolation</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-bold text-[var(--text)]">AES-256</p>
                  <p className="text-xs text-[var(--muted)]">GCM Secret Vault</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-bold text-[var(--text)]">5 Roles</p>
                  <p className="text-xs text-[var(--muted)]">Server-Enforced RBAC</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-bold text-[var(--text)]">15 / 15</p>
                  <p className="text-xs text-[var(--muted)]">Governance Modules</p>
                </div>
              </div>
            </div>

            {/* Interactive Execution & Governance Inspector */}
            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-xl">
                <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5">
                  <span className="font-mono text-xs font-semibold text-[var(--text)]">
                    LIVE TRACE INSPECTOR
                  </span>
                  <span className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[10px] text-[var(--accent)]">
                    {activeScenario.badge}
                  </span>
                </div>

                <div className="grid grid-cols-3 border-b border-[var(--border)] bg-[var(--bg)]">
                  {INSPECTOR_SCENARIOS.map((sc) => (
                    <button
                      key={sc.id}
                      onClick={() => setActiveScenario(sc)}
                      className={`border-r border-[var(--border)] px-2.5 py-2.5 text-left font-mono text-[11px] transition-colors last:border-r-0 ${
                        activeScenario.id === sc.id
                          ? 'bg-[var(--surface)] font-semibold text-[var(--accent)]'
                          : 'text-[var(--muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>

                <div className="p-4">
                  <p className="mb-4 text-xs leading-relaxed text-[var(--muted)]">
                    {activeScenario.summary}
                  </p>
                  <div className="space-y-2.5">
                    {activeScenario.steps.map((s) => (
                      <div
                        key={s.step}
                        className="rounded border border-[var(--border)] bg-[var(--bg)] p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-[var(--text)]">
                            {s.step}
                          </span>
                          <span
                            className={`font-mono text-[10px] font-bold ${
                              s.status === 'PASS'
                                ? 'text-emerald-400'
                                : s.status === 'PAUSED'
                                  ? 'text-amber-400'
                                  : s.status === 'BLOCKED'
                                    ? 'text-red-400'
                                    : 'text-[var(--muted)]'
                            }`}
                          >
                            {s.status}
                          </span>
                        </div>
                        <p className="mt-1 break-all font-mono text-[11px] text-[var(--muted)]">
                          {s.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture Strip */}
      <section id="architecture" className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="mb-8 max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--accent)]">
              Modular System Boundaries
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Three Decoupled Services. One Authoritative Ledger.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-6">
              <span className="font-mono text-xs text-[var(--accent)]">TIER 01 • PRESENTATION</span>
              <h3 className="mt-2 font-display text-lg font-bold">Next.js 15 App Router</h3>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Typed React 19 interface with TanStack Query caching, Zod validation, responsive mobile
                drawer navigation, and SSE execution streaming.
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-6">
              <span className="font-mono text-xs text-[var(--accent)]">TIER 02 • CORE API & DB</span>
              <h3 className="mt-2 font-display text-lg font-bold">Express + PostgreSQL + Redis</h3>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Owns tenants, RBAC, AES-256-GCM vault, orchestration state machine, human approval
                gates, billing simulation, and immutable audit trails.
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-6">
              <span className="font-mono text-xs text-[var(--accent)]">TIER 03 • AI SERVICE</span>
              <h3 className="mt-2 font-display text-lg font-bold">Python 3 + FastAPI + Pydantic</h3>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Stateless document extraction (PDF, MD, CSV, JSON, TXT), boundary-aware chunking,
                vector embeddings, and resilient multi-provider model routing.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 11 Core Modules Grid */}
      <section id="modules" className="border-b border-[var(--border)]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--accent)]">
                Platform Capabilities
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                Every Module Built for Production Governance
              </h2>
            </div>
            <Link href="/auth/login" className="font-mono text-xs font-semibold text-[var(--accent)] hover:underline">
              Launch Console →
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CORE_MODULES.map((m) => {
              const Icon = m.icon;
              return (
                <div
                  key={m.num}
                  className="group rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--accent)]/60"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-[var(--accent)]">{m.num}</span>
                    <Icon className="h-4 w-4 text-[var(--muted)] group-hover:text-[var(--accent)]" />
                  </div>
                  <h3 className="mt-3 font-display text-base font-bold">{m.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">{m.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5 Role-Based Access Control Matrix */}
      <section id="rbac" className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="mb-8">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--accent)]">
              Least-Privilege Authorization
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Five Enforced Enterprise Roles
            </h2>
          </div>

          <div className="divide-y divide-[var(--border)] overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg)]">
            {ROLES.map((r) => (
              <div
                key={r.key}
                className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3">
                  <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs text-[var(--accent)]">
                    {r.key}
                  </span>
                  <span className="font-display text-sm font-bold">{r.role}</span>
                </div>
                <p className="text-sm text-[var(--muted)] sm:max-w-xl sm:text-right">{r.scope}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Billing Tiers */}
      <section id="pricing" className="border-b border-[var(--border)]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="mb-8 text-center">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--accent)]">
              Metered Quotas & Billing Simulation
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Predictable Token & Spend Governance
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {[
              {
                name: 'Starter Workspace',
                price: '$29',
                tokens: '500K tokens / mo',
                cap: '$50 monthly spend cap',
                concurrency: '5 concurrent runs',
                featured: false,
              },
              {
                name: 'Growth Scale',
                price: '$149',
                tokens: '5M tokens / mo',
                cap: '$350 monthly spend cap',
                concurrency: '20 concurrent runs',
                featured: true,
              },
              {
                name: 'Enterprise Dedicated',
                price: '$599',
                tokens: '25M tokens / mo',
                cap: '$2,000 monthly spend cap',
                concurrency: '100 concurrent runs',
                featured: false,
              },
            ].map((tier) => (
              <div
                key={tier.name}
                className={`flex flex-col justify-between rounded-lg border p-6 ${
                  tier.featured
                    ? 'border-[var(--accent)] bg-[var(--surface)]'
                    : 'border-[var(--border)] bg-[var(--surface)]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-lg font-bold">{tier.name}</h3>
                    {tier.featured && (
                      <span className="rounded bg-[var(--accent)] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                        Recommended
                      </span>
                    )}
                  </div>
                  <p className="mt-4 font-display text-4xl font-bold">
                    {tier.price}
                    <span className="text-sm font-normal text-[var(--muted)]"> / month</span>
                  </p>
                  <ul className="mt-5 space-y-2.5 text-sm text-[var(--muted)]">
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[var(--accent)]" /> {tier.tokens}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[var(--accent)]" /> {tier.cap}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[var(--accent)]" /> {tier.concurrency}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[var(--accent)]" /> Full audit log & approval gates
                    </li>
                  </ul>
                </div>
                <Link
                  href="/auth/register"
                  className={`mt-6 block rounded-md px-4 py-2.5 text-center text-sm font-semibold ${
                    tier.featured
                      ? 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
                      : 'border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--muted)]'
                  }`}
                >
                  Provision {tier.name.split(' ')[0]}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[var(--surface)] py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-[var(--muted)] sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded bg-[var(--accent)] font-mono text-[10px] font-bold text-white">
              AS
            </span>
            <span className="font-semibold text-[var(--text)]">AgentSphere</span>
            <span>• Project 09 Multi-Tenant AI Control Plane</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/auth/login" className="hover:text-[var(--text)]">Sign In</Link>
            <Link href="/auth/register" className="hover:text-[var(--text)]">Register Organization</Link>
            <Link href="/dashboard/docs" className="hover:text-[var(--text)]">API Documentation</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

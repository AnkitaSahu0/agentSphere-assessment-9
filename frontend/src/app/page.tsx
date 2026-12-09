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
    label: 'Policy Copilot',
    badge: 'Completed • 112ms',
    summary: 'Answers compliance questions strictly from your organization knowledge base.',
    steps: [
      { step: '01 Safety Screening', status: 'VERIFIED', detail: 'Input checked against workspace safety policies' },
      { step: '02 Knowledge Lookup', status: 'VERIFIED', detail: 'Matched 2 verified internal policy documents' },
      { step: '03 Answer Synthesis', status: 'COMPLETED', detail: 'Grounded response generated within cost budget' },
      { step: '04 Activity Audit', status: 'LOGGED', detail: 'Execution summary saved to compliance trail' },
    ],
  },
  {
    id: 'approval',
    label: 'Approval Gate',
    badge: 'Awaiting Sign-Off',
    summary: 'High-impact actions pause automatically until an operator approves them.',
    steps: [
      { step: '01 Request Validation', status: 'VERIFIED', detail: 'Inbound operational alert validated' },
      { step: '02 Action Selection', status: 'READY', detail: 'Prepared incident escalation ticket' },
      { step: '03 Permission Check', status: 'VERIFIED', detail: 'Tool authorized on agent allowlist' },
      { step: '04 Human Sign-Off', status: 'PAUSED', detail: 'Awaiting Workflow Operator approval' },
    ],
  },
  {
    id: 'injection',
    label: 'Security Guard',
    badge: 'Blocked • 4ms',
    summary: 'Unsafe prompt overrides and cross-organization probes stop before reaching data.',
    steps: [
      { step: '01 Safety Screening', status: 'BLOCKED', detail: 'Suspicious instruction override detected' },
      { step: '02 Knowledge Vault', status: 'PROTECTED', detail: 'Organization documents remained untouched' },
      { step: '03 External Actions', status: 'PROTECTED', detail: 'No outbound tools or webhooks triggered' },
      { step: '04 Security Alert', status: 'LOGGED', detail: 'Incident recorded for Auditor review' },
    ],
  },
];

const CORE_MODULES = [
  { num: '01', title: 'Tenant Management', desc: 'Isolated organization workspaces, member roles, and scoped access keys.', icon: Layers },
  { num: '02', title: 'Agent Builder', desc: 'Configure custom AI agents, multi-step workflows, step limits, and spend caps.', icon: Cpu },
  { num: '03', title: 'Prompt Versions', desc: 'Track prompt revisions, require peer approval before publishing, and roll back anytime.', icon: Terminal },
  { num: '04', title: 'Tool Registry', desc: 'Register business actions with strict parameter validation and per-agent allowlists.', icon: KeyRound },
  { num: '05', title: 'Knowledge Ingestion', desc: 'Upload manuals, policies, PDFs, and spreadsheets into searchable organization memory.', icon: FileText },
  { num: '06', title: 'Smart Retrieval', desc: 'Surface accurate, cited answers strictly from your own organization documents.', icon: Database },
  { num: '07', title: 'Execution Traces', desc: 'Inspect every agent step, timing, cost, and outcome from start to finish.', icon: ShieldCheck },
  { num: '08', title: 'Provider Gateway', desc: 'Route workloads across multiple AI model providers with automatic failover.', icon: ArrowRight },
  { num: '09', title: 'Usage & Quotas', desc: 'Enforce monthly token budgets and spending limits before costs overrun.', icon: ShieldAlert },
  { num: '10', title: 'Human Approval', desc: 'Pause sensitive agent actions automatically until an operator signs off.', icon: UserCheck },
  { num: '11', title: 'Billing Simulation', desc: 'Manage subscription tiers, monitor live consumption, and preview statements.', icon: Lock },
];

const ROLES = [
  { role: 'Organization Owner', badge: 'Full Governance', scope: 'Full workspace control, billing plans, team roles, access keys, approvals, and prompt releases.' },
  { role: 'AI Builder', badge: 'Authoring', scope: 'Designs agents, authors prompt versions, configures tools, and uploads knowledge bases.' },
  { role: 'Workflow Operator', badge: 'Operations', scope: 'Runs workflows, monitors live executions, and approves or rejects paused actions.' },
  { role: 'Auditor', badge: 'Compliance', scope: 'Read-only review of prompt history, execution logs, approvals, billing, and audit trails.' },
  { role: 'Platform Administrator', badge: 'Administration', scope: 'Manages organization policies, model providers, usage quotas, and safety drills.' },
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
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-[var(--muted)] md:flex">
            <a href="#platform" className="transition-colors hover:text-[var(--text)]">Platform</a>
            <a href="#modules" className="transition-colors hover:text-[var(--text)]">Capabilities</a>
            <a href="#roles" className="transition-colors hover:text-[var(--text)]">Roles &amp; Security</a>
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
              <a href="#platform" onClick={() => setMobileMenuOpen(false)} className="py-1 text-[var(--muted)]">Platform</a>
              <a href="#modules" onClick={() => setMobileMenuOpen(false)} className="py-1 text-[var(--muted)]">Capabilities</a>
              <a href="#roles" onClick={() => setMobileMenuOpen(false)} className="py-1 text-[var(--muted)]">Roles &amp; Security</a>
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

      {/* Hero Section */}
      <section className="bg-architectural-grid border-b border-[var(--border)]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-7">
              <div className="mb-5 inline-flex items-center gap-2 rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-1 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
                <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                Enterprise AI Workflow Platform
              </div>
              <h1 className="font-display text-4xl font-bold leading-[1.06] tracking-[-0.03em] sm:text-5xl lg:text-6xl">
                Enterprise AI Agents Under{' '}
                <span className="text-[var(--accent)]">Deterministic Control.</span>
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-relaxed text-[var(--muted)] sm:text-lg">
                Configure multi-step AI agents, govern prompt releases, enforce tool allowlists,
                isolate organization knowledge bases, pause for human sign-off, and cap usage spend
                in one unified workspace.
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
                  <p className="text-xs text-[var(--muted)]">Tenant Data Isolation</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-bold text-[var(--text)]">256-bit</p>
                  <p className="text-xs text-[var(--muted)]">Encrypted Secret Vault</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-bold text-[var(--text)]">5 Roles</p>
                  <p className="text-xs text-[var(--muted)]">Granular Permissions</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-bold text-[var(--text)]">&lt; 15ms</p>
                  <p className="text-xs text-[var(--muted)]">Knowledge Retrieval</p>
                </div>
              </div>
            </div>

            {/* Interactive Workflow Control Preview */}
            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-xl">
                <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5">
                  <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text)]">
                    Workflow Control Preview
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
                      className={`border-r border-[var(--border)] px-2.5 py-2.5 text-center text-xs transition-colors last:border-r-0 ${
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
                          <span className="text-xs font-semibold text-[var(--text)]">
                            {s.step}
                          </span>
                          <span
                            className={`font-mono text-[10px] font-bold ${
                              s.status === 'VERIFIED' || s.status === 'COMPLETED' || s.status === 'PROTECTED'
                                ? 'text-emerald-400'
                                : s.status === 'PAUSED' || s.status === 'READY'
                                  ? 'text-amber-400'
                                  : s.status === 'BLOCKED'
                                    ? 'text-red-400'
                                    : 'text-[var(--muted)]'
                            }`}
                          >
                            {s.status}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[var(--muted)]">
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

      {/* Platform Pillars */}
      <section id="platform" className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="mb-8 max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--accent)]">
              Why AgentSphere
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Built for Zero-Trust AI Operations at Scale.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-6">
              <span className="font-mono text-xs text-[var(--accent)]">01 • ORCHESTRATION</span>
              <h3 className="mt-2 font-display text-lg font-bold">Bounded Workflow Engine</h3>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Predictable multi-step execution with hard step limits, duplicate-request protection,
                tool allowlists, and pause-and-resume human sign-off gates.
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-6">
              <span className="font-mono text-xs text-[var(--accent)]">02 • GOVERNANCE</span>
              <h3 className="mt-2 font-display text-lg font-bold">Zero-Trust Tenant Boundaries</h3>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Strict organization isolation across knowledge indexes, execution traces,
                encrypted provider credentials, scoped access keys, and audit logs.
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-6">
              <span className="font-mono text-xs text-[var(--accent)]">03 • RELIABILITY</span>
              <h3 className="mt-2 font-display text-lg font-bold">Resilient Model &amp; Knowledge Pipeline</h3>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Automated document extraction, smart chunking, grounded retrieval,
                streaming responses, and automatic provider failover.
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
      <section id="roles" className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="mb-8">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--accent)]">
              Least-Privilege Access
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Five Enterprise Workspace Roles
            </h2>
          </div>

          <div className="divide-y divide-[var(--border)] overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg)]">
            {ROLES.map((r) => (
              <div
                key={r.role}
                className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3">
                  <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs text-[var(--accent)]">
                    {r.badge}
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
              Predictable Quotas &amp; Billing
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Plans Built for Growing AI Teams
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
                      <Check className="h-4 w-4 text-[var(--accent)]" /> Full audit log &amp; approval gates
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
            <span>• Multi-Tenant AI Control Plane</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/auth/login" className="hover:text-[var(--text)]">Sign In</Link>
            <Link href="/auth/register" className="hover:text-[var(--text)]">Register Organization</Link>
            <Link href="/dashboard/docs" className="hover:text-[var(--text)]">Platform Reference</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

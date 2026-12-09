'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  BookOpen,
  Bot,
  CreditCard,
  Database,
  FileCode2,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Server,
  ShieldAlert,
  Sun,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '@/components/AuthContext';
import { useTheme } from '@/components/ThemeProvider';

const NAV_GROUPS = [
  {
    label: 'Control Plane',
    items: [
      { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
      { href: '/dashboard/agents', label: 'Agents & Workflows', icon: Bot },
      { href: '/dashboard/prompts', label: 'Prompt Versions', icon: GitBranch },
      { href: '/dashboard/tools', label: 'Tool Registry', icon: Wrench },
    ],
  },
  {
    label: 'Knowledge & Runtime',
    items: [
      { href: '/dashboard/knowledge', label: 'Knowledge Base', icon: Database },
      { href: '/dashboard/executions', label: 'Execution Traces', icon: Activity },
      { href: '/dashboard/approvals', label: 'Human Approvals', icon: UserCheck },
    ],
  },
  {
    label: 'Platform & Governance',
    items: [
      { href: '/dashboard/providers', label: 'Provider Gateway', icon: Server },
      { href: '/dashboard/billing', label: 'Usage & Billing', icon: CreditCard },
      { href: '/dashboard/governance', label: 'Tenant, RBAC & Audit', icon: ShieldAlert },
      { href: '/dashboard/docs', label: 'API & Architecture', icon: BookOpen },
    ],
  },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, loading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!loading && !session) {
      router.replace('/auth/login');
    }
  }, [loading, session, router]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  if (loading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)]">
        <div className="flex items-center gap-3 font-mono text-xs text-[var(--muted)]">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[var(--accent)]" />
          Loading AgentSphere Control Plane...
        </div>
      </div>
    );
  }

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[var(--surface)]">
      <div>
        <div className="flex h-16 items-center justify-between border-b border-[var(--border)] px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded bg-[var(--accent)] font-mono text-[11px] font-bold text-white">
              AS
            </span>
            <span className="font-display text-base font-bold tracking-tight">AgentSphere</span>
          </Link>
          <button
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation"
            className="rounded p-1 text-[var(--muted)] hover:text-[var(--text)] lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-[var(--border)] px-4 py-3">
          <p className="truncate text-xs font-semibold text-[var(--text)]">{session.tenant.name}</p>
          <div className="mt-1 flex items-center gap-2">
            <span className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--accent)]">
              {session.user.role.replace('_', ' ')}
            </span>
            <span className="font-mono text-[10px] uppercase text-[var(--muted)]">
              {session.tenant.plan}
            </span>
          </div>
        </div>

        <nav className="space-y-5 px-3 py-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 px-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.href === '/dashboard'
                      ? pathname === '/dashboard'
                      : pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[var(--accent)]/12 text-[var(--accent)] border border-[var(--accent)]/30'
                          : 'text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] border border-transparent'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      <div className="border-t border-[var(--border)] p-3">
        <div className="mb-2.5 px-2">
          <p className="truncate text-xs font-medium text-[var(--text)]">{session.user.fullName}</p>
          <p className="truncate font-mono text-[11px] text-[var(--muted)]">{session.user.email}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={toggleTheme}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)]"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
          <button
            onClick={async () => {
              await logout();
              router.push('/auth/login');
            }}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--muted)] hover:border-red-500/40 hover:text-red-400"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-[var(--border)] lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] overflow-y-auto border-r border-[var(--border)] bg-[var(--surface)]">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--border)] bg-[var(--bg)]/90 px-4 backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-1.5"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="font-display text-sm font-bold">{session.tenant.name}</span>
          </div>
          <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] uppercase text-[var(--accent)]">
            {session.user.role.replace('_', ' ')}
          </span>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}

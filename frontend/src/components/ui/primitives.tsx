'use client';

import React from 'react';
import { clsx } from 'clsx';

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap';
  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-5 py-2.5 text-sm',
  }[size];
  const variants = {
    primary: 'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] shadow-sm',
    secondary:
      'bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border)] hover:border-[var(--muted)]',
    ghost: 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]',
    danger: 'bg-red-600 text-white hover:bg-red-700',
  }[variant];

  return (
    <button className={clsx(base, sizes, variants, className)} {...props}>
      {children}
    </button>
  );
}

export function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        'rounded-lg border border-[var(--border)] bg-[var(--surface)]',
        className
      )}
    >
      {children}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const s = status.toLowerCase();
  let tone = 'bg-[var(--surface-2)] text-[var(--muted)] border-[var(--border)]';
  if (['completed', 'approved', 'active', 'indexed', 'healthy', 'contained'].some((k) => s.includes(k))) {
    tone = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
  } else if (['awaiting_approval', 'pending', 'pending_review', 'running', 'processing'].some((k) => s.includes(k))) {
    tone = 'bg-amber-500/10 text-amber-400 border-amber-500/30';
  } else if (['failed', 'rejected', 'budget_exceeded', 'cancelled', 'suspended', 'blocked'].some((k) => s.includes(k))) {
    tone = 'bg-red-500/10 text-red-400 border-red-500/30';
  }

  return (
    <span
      className={clsx(
        'inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider',
        tone
      )}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function InputField({
  label,
  error,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
        {label}
      </span>
      <input
        className={clsx(
          'w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--muted)]/60 focus:border-[var(--accent)] focus:outline-none',
          className
        )}
        {...props}
      />
      {error && <span className="block text-xs text-red-400">{error}</span>}
    </label>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent)]">
            {eyebrow}
          </p>
        )}
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center">
      <p className="font-display text-base font-semibold text-[var(--text)]">{title}</p>
      <p className="mt-1 max-w-md text-sm text-[var(--muted)]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

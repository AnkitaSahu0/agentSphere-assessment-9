'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Eye, EyeOff, Lock } from 'lucide-react';
import { apiFetch, SessionData } from '@/lib/api';
import { useAuth } from '@/components/AuthContext';
import { loginSchema } from '@/lib/schemas';
import { Button, Card, InputField } from '@/components/ui/primitives';

export default function LoginPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.errors[0]?.message || 'Check your credentials');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiFetch<SessionData>('/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify(parsed.data),
      });
      setSession(data);
      router.push('/dashboard');
    } catch (err: any) {
      setError(err?.message || 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-architectural-grid flex min-h-screen flex-col justify-center px-4 py-12 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to AgentSphere
        </Link>

        <Card className="p-6 sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded bg-[var(--accent)] font-mono text-xs font-bold text-white">
              AS
            </span>
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight">Sign In to AgentSphere</h1>
              <p className="text-xs text-[var(--muted)]">Authenticate to your organization control plane</p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <InputField
              label="Work Email"
              type="email"
              autoComplete="email"
              placeholder="name@organization.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <div className="space-y-1.5">
              <span className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
                Password
              </span>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 pr-10 text-sm text-[var(--text)] placeholder:text-[var(--muted)]/60 focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text)]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button type="submit" disabled={submitting} className="w-full" size="lg">
              <Lock className="h-4 w-4" />
              {submitting ? 'Authenticating...' : 'Sign In'}
            </Button>
          </form>

          <p className="mt-6 border-t border-[var(--border)] pt-4 text-center text-xs text-[var(--muted)]">
            Need a new tenant workspace?{' '}
            <Link href="/auth/register" className="font-semibold text-[var(--accent)] hover:underline">
              Create Organization
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Building2 } from 'lucide-react';
import { apiFetch, SessionData } from '@/lib/api';
import { useAuth } from '@/components/AuthContext';
import { registerSchema } from '@/lib/schemas';
import { Button, Card, InputField } from '@/components/ui/primitives';

export default function RegisterPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [organizationName, setOrganizationName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [plan, setPlan] = useState<'starter' | 'growth' | 'enterprise'>('starter');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = registerSchema.safeParse({ organizationName, fullName, email, password, plan });
    if (!parsed.success) {
      setError(parsed.error.errors[0]?.message || 'Check registration fields');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiFetch<SessionData>('/auth/register', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify(parsed.data),
      });
      setSession(data);
      router.push('/dashboard');
    } catch (err: any) {
      setError(err?.message || 'Registration failed');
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
              <h1 className="font-display text-xl font-bold tracking-tight">Provision Organization</h1>
              <p className="text-xs text-[var(--muted)]">Create an isolated tenant with Organization Owner access</p>
            </div>
          </div>

          {error && (
            <div role="alert" className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <InputField
              label="Organization Name"
              placeholder="Acme Robotics Inc."
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              required
            />
            <InputField
              label="Your Full Name"
              placeholder="Jordan Taylor"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
            <InputField
              label="Owner Email"
              type="email"
              placeholder="jordan@acmerobotics.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <InputField
              label="Password (8+ characters)"
              type="password"
              placeholder="Create a strong password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            <label className="block space-y-1.5">
              <span className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
                Subscription Tier
              </span>
              <select
                value={plan}
                onChange={(e) => setPlan(e.target.value as any)}
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="starter">Starter ($29/mo • 500K tokens)</option>
                <option value="growth">Growth ($149/mo • 5M tokens)</option>
                <option value="enterprise">Enterprise ($599/mo • 25M tokens)</option>
              </select>
            </label>

            <Button type="submit" disabled={submitting} className="w-full" size="lg">
              <Building2 className="h-4 w-4" />
              {submitting ? 'Provisioning Tenant...' : 'Create Organization'}
            </Button>
          </form>

          <p className="mt-6 border-t border-[var(--border)] pt-4 text-center text-xs text-[var(--muted)]">
            Already have an account?{' '}
            <Link href="/auth/login" className="font-semibold text-[var(--accent)] hover:underline">
              Sign In
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}

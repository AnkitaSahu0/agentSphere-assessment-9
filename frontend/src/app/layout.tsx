import type { Metadata } from 'next';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { QueryProvider } from '@/components/QueryProvider';
import { AuthProvider } from '@/components/AuthContext';

export const metadata: Metadata = {
  title: 'AgentSphere — Multi-Tenant AI Agent & Workflow Automation Platform',
  description:
    'Enterprise AI SaaS control plane for configuring bounded AI agents, prompt versions, tool allowlists, tenant-isolated knowledge retrieval, human approvals, and cost governance.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased selection:bg-[var(--accent)] selection:text-white">
        <ThemeProvider>
          <QueryProvider>
            <AuthProvider>{children}</AuthProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

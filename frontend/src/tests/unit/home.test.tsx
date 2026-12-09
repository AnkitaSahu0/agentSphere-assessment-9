import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import HomePage from '@/app/page';
import { ThemeProvider } from '@/components/ThemeProvider';
import { AuthProvider } from '@/components/AuthContext';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/',
}));

describe('AgentSphere HomePage', () => {
  it('renders bold hero, interactive trace inspector, and 11 core modules', () => {
    render(
      <ThemeProvider>
        <AuthProvider>
          <HomePage />
        </AuthProvider>
      </ThemeProvider>
    );

    expect(screen.getByText(/Enterprise AI Agents Under/i)).toBeInTheDocument();
    expect(screen.getByText('Tenant Management')).toBeInTheDocument();
    expect(screen.getByText('Billing Simulation')).toBeInTheDocument();
    expect(screen.getByText('Organization Owner')).toBeInTheDocument();

    // Switch live trace inspector scenario
    fireEvent.click(screen.getByText('03 / Injection Defense'));
    expect(screen.getByText(/BLOCKED • 4ms/i)).toBeInTheDocument();
  });
});

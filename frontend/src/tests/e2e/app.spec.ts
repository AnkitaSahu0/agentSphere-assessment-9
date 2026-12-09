import { expect, test } from '@playwright/test';

const SEED_PASS = process.env.SEED_USER_PASSWORD || 'AgentSphere@2026!';

test('responsive home page has zero horizontal overflow and signs in cleanly', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(/Enterprise AI Agents Under/i)).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);

  await page.goto('/auth/login');
  await page.getByPlaceholder('name@organization.com').fill('owner@agentsphere.local');
  await page.getByPlaceholder('Enter your password').fill(SEED_PASS);
  await page.getByRole('button', { name: /Sign In/i }).click();

  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByText('Apex Meridian Labs')).toBeVisible();
});

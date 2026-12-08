import { defineConfig } from '@playwright/test';

const port = 3100;
const baseURL = process.env.BBK_E2E_APP_URL || process.env.BBK_E2E_LOCAL_URL || `http://127.0.0.1:${port}`;
const localEditorTarget = process.env.BBK_E2E_TARGET === 'local';
const stagingEditorTarget = process.env.BBK_E2E_TARGET === 'staging';
const mockBackend = process.env.BBK_E2E_MOCK_BACKEND === '1';
if (mockBackend && localEditorTarget) throw new Error('Mock backend mode cannot be combined with local-editor E2E.');

if (localEditorTarget) {
  const localProjectRef = process.env.BBK_E2E_PROJECT_REF ?? '';
  const localSupabaseUrl = process.env.BBK_E2E_SUPABASE_URL ?? '';
  const localAnonKey = process.env.BBK_E2E_SUPABASE_ANON_KEY ?? '';
  if (localProjectRef === 'mplzoqudbzrevhehghbc' || localSupabaseUrl.includes('mplzoqudbzrevhehghbc')) {
    throw new Error('Local Editor E2E explicitly refuses the production Supabase project.');
  }
  let parsedApp: URL | undefined;
  let parsedSupabase: URL | undefined;
  try {
    parsedApp = new URL(process.env.BBK_E2E_APP_URL ?? '');
    parsedSupabase = new URL(localSupabaseUrl);
  } catch {
    throw new Error('Local Editor E2E needs valid local-only app and Supabase URLs.');
  }
  const isLoopback = (hostname: string) => ['127.0.0.1', 'localhost', '[::1]'].includes(hostname);
  if (process.env.BBK_E2E_LOCAL_CONFIRMATION !== 'I_APPROVE_LOCAL_TEST_DATA_ONLY'
    || !/^bbk-e2e-[a-f0-9]{8}$/.test(localProjectRef)
    || parsedApp.protocol !== 'http:' || !isLoopback(parsedApp.hostname) || parsedApp.port !== String(port)
    || new URL(baseURL).origin !== parsedApp.origin
    || parsedSupabase.protocol !== 'http:' || !isLoopback(parsedSupabase.hostname) || parsedSupabase.port !== '54321'
    || process.env.NEXT_PUBLIC_SUPABASE_URL !== localSupabaseUrl
    || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY !== localAnonKey
    || localAnonKey.length === 0) {
    throw new Error('Local Editor E2E refused: project marker and loopback-only endpoints did not match the guard.');
  }
}

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  timeout: 30_000,
  expect: { timeout: 8_000 },
  use: {
    baseURL,
    actionTimeout: 10_000,
    browserName: 'chromium',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'off',
    video: 'off',
  },
  webServer: stagingEditorTarget || process.env.BBK_E2E_NO_LOCAL_SERVER ? undefined : {
    command: `npm run dev -- --port ${port}`,
    url: baseURL,
    reuseExistingServer: !localEditorTarget && !process.env.CI,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_SITE_URL: baseURL,
      NEXT_PUBLIC_SUPABASE_URL: localEditorTarget ? process.env.BBK_E2E_SUPABASE_URL ?? '' : mockBackend ? 'https://bbk-e2e.invalid' : '',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: localEditorTarget ? process.env.BBK_E2E_SUPABASE_ANON_KEY ?? '' : mockBackend ? 'bbk-e2e-only-not-a-secret' : '',
      SUPABASE_URL: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
      BBK_EDITORIAL_RBAC_V2: localEditorTarget || mockBackend ? 'true' : 'false',
    },
  },
});

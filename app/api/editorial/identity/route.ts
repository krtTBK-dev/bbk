import { NextResponse } from 'next/server';
import { createEditorialRuntimeIdentity } from '@/lib/editorial/runtime-identity';
import { OFFICIAL_GMAIL_ADDRESS } from '@/lib/editorial/email-provider';

/**
 * Non-secret runtime identity used by the guarded staging acceptance runner.
 * Values come from the same deployment environment used by the editorial API,
 * not from headers or query parameters supplied by the runner.
 */
export async function GET(request: Request) {
  const identity = createEditorialRuntimeIdentity({
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
    requestUrl: request.url,
    deploymentEnvironment: process.env.BBK_DEPLOYMENT_ENVIRONMENT,
    workerTargetName: process.env.BBK_WORKER_TARGET_NAME,
    emailProvider: process.env.BBK_EMAIL_PROVIDER,
    emailFrom: process.env.BBK_EMAIL_PROVIDER?.trim().toLowerCase() === 'apps_script_gmail'
      ? OFFICIAL_GMAIL_ADDRESS : process.env.BBK_EMAIL_FROM,
  });

  return NextResponse.json(identity, { headers: { 'Cache-Control': 'no-store' } });
}

export interface EditorialRuntimeIdentity {
  projectRef: string | null;
  canonicalHost: string | null;
  requestHost: string | null;
  deploymentEnvironment: 'staging' | 'production' | 'unknown';
  workerTargetName: string | null;
  emailProvider: string | null;
  emailFrom: string | null;
}

export function createEditorialRuntimeIdentity(input: {
  supabaseUrl: string | undefined;
  siteUrl: string | undefined;
  requestUrl: string;
  deploymentEnvironment: string | undefined;
  workerTargetName?: string | undefined;
  emailProvider?: string | undefined;
  emailFrom?: string | undefined;
}): EditorialRuntimeIdentity {
  let projectRef: string | null = null;
  try {
    const parsed = new URL(input.supabaseUrl ?? '');
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.supabase.co')) {
      projectRef = parsed.hostname.split('.')[0];
    }
  } catch {
    projectRef = null;
  }

  let canonicalHost: string | null = null;
  try { canonicalHost = new URL(input.siteUrl ?? '').host.toLowerCase(); }
  catch { canonicalHost = null; }

  let requestHost: string | null = null;
  try { requestHost = new URL(input.requestUrl).host.toLowerCase(); }
  catch { requestHost = null; }

  const deploymentEnvironment = input.deploymentEnvironment === 'staging' || input.deploymentEnvironment === 'production'
    ? input.deploymentEnvironment
    : 'unknown';

  return {
    projectRef, canonicalHost, requestHost, deploymentEnvironment,
    workerTargetName: input.workerTargetName?.trim() || null,
    emailProvider: input.emailProvider?.trim().toLowerCase() || null,
    emailFrom: input.emailFrom?.trim() || null,
  };
}

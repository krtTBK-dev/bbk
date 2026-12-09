export function assertSafeEditorialStagingTarget({
  appUrl,
  supabaseUrl,
  expectedProjectRef,
  stagingAppHost,
  productionAppHosts,
  productionProjectRef,
  productionWorkerHost,
}) {
  if (appUrl.protocol !== 'https:' || supabaseUrl.protocol !== 'https:') {
    throw new Error('Application and Supabase staging URLs must use HTTPS.');
  }
  const hostname = appUrl.hostname.toLowerCase();
  const approvedStagingHost = stagingAppHost.trim().toLowerCase();
  const productionHosts = productionAppHosts.map((host) => host.trim().toLowerCase()).filter(Boolean);
  if (!approvedStagingHost || hostname !== approvedStagingHost) {
    throw new Error('Application URL does not match the explicitly approved staging app hostname.');
  }
  if (!productionHosts.length || productionHosts.some((host) => host.includes('://') || host.includes('/') || host.includes('*'))) {
    throw new Error('A non-empty list of production hostnames is required; use comma-separated bare hosts.');
  }
  if (productionHosts.includes(hostname) || hostname === productionWorkerHost.toLowerCase()) {
    throw new Error('Application hostname is production; refusing staging acceptance.');
  }
  const projectRef = supabaseUrl.hostname.split('.')[0];
  if (projectRef === productionProjectRef || expectedProjectRef === productionProjectRef) {
    throw new Error('Supabase project is production; refusing staging acceptance.');
  }
  if (!supabaseUrl.hostname.endsWith('.supabase.co') || projectRef !== expectedProjectRef) {
    throw new Error('Supabase URL does not match the explicitly expected non-production project ref.');
  }
  return projectRef;
}

export function assertEditorialAppRuntimeIdentity(identity, { expectedProjectRef, appHost, productionProjectRef, expectedWorkerName, expectedEmailProvider, expectedEmailFrom }) {
  if (identity?.deploymentEnvironment !== 'staging'
      || identity?.projectRef !== expectedProjectRef
      || identity?.canonicalHost !== appHost.toLowerCase()
      || identity?.requestHost !== appHost.toLowerCase()
      || (expectedWorkerName && identity?.workerTargetName !== expectedWorkerName)
      || (expectedEmailProvider && identity?.emailProvider !== expectedEmailProvider.toLowerCase())
      || (expectedEmailFrom && identity?.emailFrom !== expectedEmailFrom)) {
    throw new Error('Application runtime does not attest the expected staging environment, canonical host and Supabase project.');
  }
  if (identity.projectRef === productionProjectRef) {
    throw new Error('Application runtime uses the production Supabase project.');
  }
}

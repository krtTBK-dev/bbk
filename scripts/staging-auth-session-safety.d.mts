export interface StagingTestAccount {
  role: string;
  email: string;
  password: string;
}

export interface RevokeStagingTestAccountSessionsOptions {
  supabaseUrl: string;
  projectRef: string;
  anonKey: string;
  accounts: StagingTestAccount[];
}

export function revokeStagingTestAccountSessions(
  options: RevokeStagingTestAccountSessionsOptions,
): Promise<string[]>;

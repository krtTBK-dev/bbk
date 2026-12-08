export type EmailProviderConfiguration = {
  provider: string;
  apiKey: string;
  from: string;
  replyTo?: string;
};

export class EmailProviderConfigurationError extends Error {
  constructor() { super('Email provider configuration is incomplete or unsupported.'); }
}

export class EmailDeliveryError extends Error {
  readonly retryable: boolean;
  readonly code: string;
  constructor(code: string, retryable: boolean) {
    super('Email provider did not confirm delivery.');
    this.name = 'EmailDeliveryError';
    this.code = code;
    this.retryable = retryable;
  }
}

export type EmailSender = {
  sendInvitation(input: {
    idempotencyKey: string;
    to: string;
    actionLink: string;
    targetRole: 'journalist' | 'assistant_chief_editor' | 'chief_editor';
  }): Promise<{ providerMessageId: string }>;
};

function validSender(value: string) {
  return value.length <= 320 && !/[\r\n]/.test(value) && /<[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>|^[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+$/.test(value);
}

export function getEmailProviderConfiguration(env: NodeJS.ProcessEnv = process.env): EmailProviderConfiguration {
  const provider = env.BBK_EMAIL_PROVIDER?.trim().toLowerCase() ?? '';
  const apiKey = env.RESEND_API_KEY?.trim() ?? '';
  const from = env.BBK_EMAIL_FROM?.trim() ?? '';
  const replyTo = env.BBK_EMAIL_REPLY_TO?.trim();
  if (provider !== 'resend' || !apiKey || !validSender(from)
      || (replyTo && (!validSender(replyTo) || /[\r\n]/.test(replyTo)))) {
    throw new EmailProviderConfigurationError();
  }
  return { provider, apiKey, from, ...(replyTo ? { replyTo } : {}) };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

/** Resend adapter. The stable outbox key + stable persisted payload makes retries idempotent. */
export function createEmailSender(
  configuration: EmailProviderConfiguration = getEmailProviderConfiguration(),
  fetchImpl: typeof fetch = fetch,
): EmailSender {
  return {
    async sendInvitation({ idempotencyKey, to, actionLink, targetRole }) {
      let link: URL;
      try { link = new URL(actionLink); }
      catch { throw new EmailDeliveryError('auth_link_invalid', false); }
      if (link.protocol !== 'https:' || link.username || link.password) {
        throw new EmailDeliveryError('auth_link_invalid', false);
      }
      const roleName = targetRole === 'assistant_chief_editor'
        ? 'Penolong Ketua Editor'
        : targetRole === 'chief_editor' ? 'Ketua Editor' : 'Wartawan';
      const safeLink = escapeHtml(link.toString());
      const body = {
        from: configuration.from,
        to: [to],
        ...(configuration.replyTo ? { reply_to: configuration.replyTo } : {}),
        subject: 'Jemputan pasukan editorial Berita Bukit Kepayang',
        text: `Anda dijemput menyertai pasukan editorial BBK sebagai ${roleName}. Lengkapkan pendaftaran melalui pautan selamat ini: ${link.toString()} Pautan ini sekali guna dan tertakluk pada tempoh sah yang ditetapkan.`,
        html: `<p>Anda dijemput menyertai pasukan editorial Berita Bukit Kepayang sebagai <strong>${roleName}</strong>.</p><p><a href="${safeLink}">Terima jemputan dan lengkapkan pendaftaran</a></p><p>Pautan ini sekali guna dan tertakluk pada tempoh sah yang ditetapkan.</p>`,
      };
      let response: Response;
      try {
        response = await fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${configuration.apiKey}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(12_000),
        });
      } catch {
        throw new EmailDeliveryError('provider_network', true);
      }
      if (!response.ok) {
        const transient = response.status === 408 || response.status === 409 || response.status === 429 || response.status >= 500;
        throw new EmailDeliveryError(transient ? `provider_http_${response.status}` : `provider_rejected_${response.status}`, transient);
      }
      let receipt: unknown;
      try { receipt = await response.json(); }
      catch { throw new EmailDeliveryError('provider_invalid_ack', true); }
      const providerMessageId = receipt && typeof receipt === 'object' && 'id' in receipt
        && typeof receipt.id === 'string' ? receipt.id : '';
      if (!providerMessageId) throw new EmailDeliveryError('provider_invalid_ack', true);
      return { providerMessageId };
    },
  };
}

export function formatEditorialApiError(status: number, message: unknown, fallback: string): string {
  const detail = typeof message === 'string' && message.trim() ? message.trim() : fallback;
  if (detail.startsWith('Ralat input:') || detail.startsWith('Kegagalan pangkalan data:') || detail.startsWith('Rekod editorial tidak ditemui:')) return detail;
  if (status === 400 || status === 413 || status === 422) return `Ralat input: ${detail}`;
  if (status === 503 || status === 502 || status === 504 || status === 0) return `Kegagalan pangkalan data: ${detail}`;
  if (status === 404) return `Rekod editorial tidak ditemui: ${detail}`;
  return detail;
}

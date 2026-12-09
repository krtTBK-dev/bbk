/**
 * Public application URL configured per deployment. Never infer a deployment URL
 * from the request host: that can turn a staging email into a production link.
 */
export function getPublicSiteUrl(): URL | null {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!configured) return null;
  try {
    const url = new URL(configured);
    const hostname = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash
        || hostname === 'localhost' || hostname.endsWith('.localhost') || hostname === '::1' || hostname === '[::1]'
        || hostname === '0.0.0.0' || /^127\\./.test(hostname) || (url.pathname !== '/' && url.pathname !== '')) return null;
    url.pathname = '';
    return url;
  } catch {
    return null;
  }
}

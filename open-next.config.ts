import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// No R2 cache binding configured: preview/build stays self-contained and
// doesn't require creating Cloudflare resources or changing live data.
export default defineCloudflareConfig();

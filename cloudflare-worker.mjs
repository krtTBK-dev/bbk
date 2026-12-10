// OpenNext's generated handler remains the only fetch implementation. This thin
// wrapper adds a project-pinned Cron trigger for the authenticated outbox worker.
import openNextWorker from './.open-next/worker.js';
import { dispatchEditorialOutbox } from './lib/editorial/outbox-cron.mjs';

export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from './.open-next/worker.js';

const worker = {
  fetch(request, env, ctx) {
    return openNextWorker.fetch(request, env, ctx);
  },
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(dispatchEditorialOutbox(env)
      .then((summary) => console.log('[editorial-outbox] scheduled run completed', summary))
      .catch(() => console.error('[editorial-outbox] scheduled run failed; inspect outbox state and Worker status')));
  },
};

export default worker;

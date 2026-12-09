export function articleSlugFilterForRun(runId) {
  if (!/^bbk-e2e-[a-f0-9]{12}$/.test(runId)) {
    throw new Error('Article cleanup requires a validated staging E2E run ID.');
  }
  const filter = `like.bbk-e2e-${runId}*`;
  const expectedSlugs = [
    `bbk-e2e-${runId}`,
    `bbk-e2e-${runId}-attempt-0`,
    `bbk-e2e-${runId}-attempt-1`,
  ];
  if (!expectedSlugs.every((slug) => runArticleSlugFilterMatches(filter, slug))) {
    throw new Error('Article cleanup slug filter does not cover the run and its retry attempts.');
  }
  return filter;
}

export function runArticleSlugFilterMatches(filter, slug) {
  const match = /^like\.([a-z0-9-]+)\*$/.exec(filter);
  return Boolean(match && slug.startsWith(match[1]));
}

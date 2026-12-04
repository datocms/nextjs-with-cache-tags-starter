import { expect, test } from '@playwright/test';
import { e2eConfig } from './config.ts';
import {
  associations,
  fireInvalidationWebhook,
  invalidationPayload,
  mockCda,
  settle,
  shellGeneratedAt,
  visit,
} from './helpers.ts';

/**
 * These tests exercise the whole cache tags loop:
 *
 *   render page -> store "query id <-> cache tags" in the DB
 *   -> webhook with DatoCMS cache tags -> revalidateTag(query id)
 *   -> next request re-renders with fresh content
 *
 * They run serially against a single app instance, and every test starts
 * from a clean, fully invalidated cache.
 *
 * Note that `<Link>` prefetching makes Next.js render (and therefore query)
 * more pages than the ones explicitly visited, so the tests wait for the
 * queries to settle and never assert on exact query counts.
 */
test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ request }) => {
  await mockCda.reset();
  await request.post('/api/invalidate-all', {
    headers: { 'Webhook-Token': e2eConfig.webhookToken },
  });
  await mockCda.clearRequests();
});

test('stores the association between each query and its cache tags', async ({
  page,
}) => {
  await visit(page, '/authors/author-1');

  const rows = await associations.all();
  const tagsByQueryId = new Map<string, string[]>();

  for (const { queryId, cacheTag } of rows) {
    tagsByQueryId.set(queryId, [
      ...(tagsByQueryId.get(queryId) ?? []),
      cacheTag,
    ]);
  }

  // The Author query is tagged with exactly `author:author-1` and `site`
  // (other queries may reference the author too, e.g. prefetched posts).
  expect([...tagsByQueryId.values()]).toContainEqual([
    'author:author-1',
    'site',
  ]);
  // The layout's LastPost query has a time-based cache: the webhook must
  // never invalidate it, so its tags are not stored.
  expect([...tagsByQueryId.values()]).not.toContainEqual(['post-list', 'site']);
});

test('serves pages from the cache without hitting the Content Delivery API', async ({
  page,
}) => {
  await visit(page, '/posts/second-post');
  const initialTimestamp = shellGeneratedAt('/posts/second-post');
  const initialRequests = await mockCda.requestCount();

  expect(initialRequests).toBeGreaterThan(0);

  await visit(page, '/posts/second-post');
  await page.reload();
  await settle();

  expect(shellGeneratedAt('/posts/second-post')).toBe(initialTimestamp);
  expect(await mockCda.requestCount()).toBe(initialRequests);
});

test('rejects invalidation webhooks without a valid token', async ({
  page,
  request,
}) => {
  await page.goto('/authors/author-1');
  await mockCda.updateAuthor('author-1', { name: 'Someone Else' });

  const missing = await fireInvalidationWebhook(
    request,
    ['author:author-1'],
    null,
  );
  expect(missing.status()).toBe(401);

  const wrong = await fireInvalidationWebhook(
    request,
    ['author:author-1'],
    'nope',
  );
  expect(wrong.status()).toBe(401);

  await page.goto('/authors/author-1');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jane Doe');
});

test('re-renders only the pages affected by the invalidated tags', async ({
  page,
  request,
}) => {
  // Warm up the cache of three different pages.
  await visit(page, '/');
  const homeTimestamp = shellGeneratedAt('/');
  await visit(page, '/posts/second-post');
  await visit(page, '/authors/author-1');

  // Content changes in the CMS, but cached pages keep showing the old name.
  await mockCda.updateAuthor('author-1', { name: 'Janet Doe' });
  await visit(page, '/authors/author-1');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jane Doe');

  // At least the Author query and the CurrentPost query of second-post.
  const affectedQueryIds = await associations.queryIdsForTag('author:author-1');
  expect(affectedQueryIds.length).toBeGreaterThanOrEqual(2);

  const untouchedQueryIds = (await associations.all())
    .map((row) => row.queryId)
    .filter((queryId) => !affectedQueryIds.includes(queryId));
  expect(untouchedQueryIds).not.toHaveLength(0);

  await mockCda.clearRequests();

  // DatoCMS notifies the app: only the queries tagged with `author:author-1`
  // get invalidated...
  const response = await fireInvalidationWebhook(request, ['author:author-1']);
  expect(response.status()).toBe(200);
  const { cacheTags, queryIds } = await response.json();
  expect(cacheTags).toEqual(['author:author-1']);
  expect([...queryIds].sort()).toEqual([...affectedQueryIds].sort());

  // ...so the author page and the post page pick up the change...
  await page.goto('/authors/author-1');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Janet Doe');

  await page.goto('/posts/second-post');
  await expect(page.locator('main a[href="/authors/author-1"]')).toHaveText(
    'Janet Doe',
  );

  // ...while the homepage is still served from the cache.
  await visit(page, '/');
  expect(shellGeneratedAt('/')).toBe(homeTimestamp);
  expect(await mockCda.requestCount('RecentPosts')).toBe(0);

  // The invalidated queries were re-executed and their tags stored again,
  // while the associations of the untouched queries were left alone.
  const storedQueryIds = (await associations.all()).map((row) => row.queryId);
  expect(await associations.queryIdsForTag('author:author-1')).toEqual(
    expect.arrayContaining(affectedQueryIds),
  );
  expect(storedQueryIds).toEqual(expect.arrayContaining(untouchedQueryIds));
});

test('invalidating a post refreshes the lists that include it', async ({
  page,
  request,
}) => {
  await visit(page, '/');
  await visit(page, '/posts/fourth-post');
  await visit(page, '/authors/author-1');
  const authorTimestamp = shellGeneratedAt('/authors/author-1');

  await mockCda.updatePost('post-4', { title: 'Fourth post, revised' });

  await page.goto('/');
  await expect(page.locator('main ul li a').first()).toHaveText('Fourth post');

  const response = await fireInvalidationWebhook(request, ['post:post-4']);
  expect(response.status()).toBe(200);

  await page.goto('/');
  await expect(page.locator('main ul li a').first()).toHaveText(
    'Fourth post, revised',
  );

  await page.goto('/posts/fourth-post');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Fourth post, revised',
  );

  // The author page does not depend on the post, so it is untouched.
  await visit(page, '/authors/author-1');
  expect(shellGeneratedAt('/authors/author-1')).toBe(authorTimestamp);
});

test('publishing a post refreshes the sibling links of the other posts without regenerating their pages', async ({
  page,
  request,
}) => {
  await visit(page, '/posts/third-post');
  await visit(page, '/posts/fourth-post');
  const thirdPostTimestamp = shellGeneratedAt('/posts/third-post');
  const fourthPostTimestamp = shellGeneratedAt('/posts/fourth-post');

  await mockCda.updatePost('post-4', { title: 'Fourth post, revised' });
  await mockCda.clearRequests();

  // Publishing a post makes DatoCMS invalidate the tag of the record and the
  // tag of the whole collection.
  const response = await fireInvalidationWebhook(request, [
    'post:post-4',
    'post-list',
  ]);
  expect(response.status()).toBe(200);

  // The third post links to the fourth one: the link shows the new title...
  await visit(page, '/posts/third-post');
  await expect(page.locator('main a[href="/posts/fourth-post"]')).toHaveText(
    'Fourth post, revised',
  );

  // ...but its page is still the one generated before: only the sibling
  // links, which are streamed on each visit, ran their query again.
  expect(shellGeneratedAt('/posts/third-post')).toBe(thirdPostTimestamp);
  expect(await mockCda.requestCount('PreviousAndNextPosts')).toBeGreaterThan(0);
  expect(
    (await mockCda.requests()).filter(
      ({ operationName, variables }) =>
        operationName === 'CurrentPost' && variables?.slug === 'third-post',
    ),
  ).toHaveLength(0);

  // The page of the published post itself is regenerated.
  await visit(page, '/posts/fourth-post');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Fourth post, revised',
  );
  await expect
    .poll(() => shellGeneratedAt('/posts/fourth-post'))
    .toBeGreaterThan(fourthPostTimestamp);
  expect(
    (await mockCda.requests()).filter(
      ({ operationName, variables }) =>
        operationName === 'CurrentPost' && variables?.slug === 'fourth-post',
    ),
  ).toHaveLength(1);

  // By now the third post would have been regenerated too, if it had to be.
  await visit(page, '/posts/third-post');
  expect(shellGeneratedAt('/posts/third-post')).toBe(thirdPostTimestamp);
});

test('ignores tags that no cached query references', async ({
  page,
  request,
}) => {
  await visit(page, '/');
  const timestamp = shellGeneratedAt('/');

  const response = await fireInvalidationWebhook(request, ['unknown-tag']);
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({
    cacheTags: ['unknown-tag'],
    queryIds: [],
  });

  await visit(page, '/');
  expect(shellGeneratedAt('/')).toBe(timestamp);
});

test('accepts the exact payload shape sent by DatoCMS', async ({ request }) => {
  const response = await request.post('/api/invalidate-cache-tags', {
    headers: { 'Webhook-Token': e2eConfig.webhookToken },
    data: invalidationPayload(['site']),
  });

  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ cacheTags: ['site'] });
});

test('/api/invalidate-all wipes the cache and the stored associations', async ({
  page,
  request,
}) => {
  await visit(page, '/');
  const timestamp = shellGeneratedAt('/');
  expect(await associations.all()).not.toHaveLength(0);

  const unauthorized = await request.post('/api/invalidate-all');
  expect(unauthorized.status()).toBe(401);

  const response = await request.post('/api/invalidate-all', {
    headers: { 'Webhook-Token': e2eConfig.webhookToken },
  });
  expect(response.status()).toBe(200);
  expect(await associations.all()).toHaveLength(0);

  await visit(page, '/');
  await expect.poll(() => shellGeneratedAt('/')).toBeGreaterThan(timestamp);
  expect(await associations.all()).not.toHaveLength(0);
});

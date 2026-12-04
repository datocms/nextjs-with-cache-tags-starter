import { createHash } from 'node:crypto';
import { rawExecuteQuery } from '@datocms/cda-client';
import type { TadaDocumentNode } from 'gql.tada';
import { print } from 'graphql';
import { cacheLife, cacheTag } from 'next/cache';
import { parseXCacheTagsResponseHeader } from './cache-tags';
import { storeQueryCacheTags } from './database';

/*
 * This project uses Next.js Cache Components: instead of caching whole routes,
 * you cache functions and components with the `'use cache'` directive, and
 * Next.js puts their output in the page's static shell.
 *
 * This file offers the three ways a query to DatoCMS gets cached here. Pick
 * one per component, depending on how fresh that content has to be:
 *
 * 1. `executeQuery()`: cached until DatoCMS says the content changed.
 * 2. `fetchAndTagQuery()`: the same, for a component that is itself cached
 *    (see `components/PostNavigation.tsx`).
 * 3. `executeQueryWithTimeBasedCache()`: refreshed every minute, no webhook.
 *
 * `executeQueryWithoutCache()` is for `generateStaticParams()`, which only
 * runs at build time.
 */

/** A tag shared by every cached query, to invalidate them all at once. */
export const EVERY_QUERY_TAG = 'datocms';

/*
 * 1. CACHED UNTIL DATOCMS SAYS SO
 *
 * Executes a GraphQL query using the DatoCMS Content Delivery API, and caches
 * the result until the "Cache Tags Invalidation" webhook invalidates it.
 *
 * Use it for content that must be fresh as soon as an editor publishes. The
 * result ends up in the static shell of every page that calls it, so each of
 * those pages is regenerated when the query is invalidated.
 */
export async function executeQuery<
  Result = unknown,
  Variables = Record<string, unknown>,
>(query: TadaDocumentNode<Result, Variables>, variables?: Variables) {
  'use cache';

  return fetchAndTagQuery(query, variables);
}

/*
 * 2. THE SAME, INSIDE A CACHE SCOPE YOU OPEN YOURSELF
 *
 * Call this only from a function or component that has its own `'use cache'`
 * (or `'use cache: remote'`) directive: `cacheTag()` and `cacheLife()` apply
 * to the closest cache scope.
 *
 * To support cache invalidation, we tag the cache entry with a unique query
 * identifier.
 *
 * Why a "Query ID" instead of tagging the entry with the DatoCMS Cache Tags
 * themselves? Because Next.js accepts at most 128 tags per cache entry (each
 * up to 256 characters), while a single DatoCMS query can easily return more
 * than that: a list of posts references every post, every author, every asset,
 * every block... So the entry gets exactly ONE tag, the Query ID, and the
 * "Query ID <-> DatoCMS Cache Tags" mapping is kept out of Next.js.
 *
 * When a "Cache Tags Invalidation" webhook is received from DatoCMS, we need to
 * identify and invalidate the relevant cached queries. To achieve this, we
 * store the mapping between the unique identifier and the DatoCMS Cache Tags in
 * a persistent Turso database for future reference. Read more about the
 * pattern: https://www.datocms.com/docs/next-js/using-cache-tags
 */
export async function fetchAndTagQuery<
  Result = unknown,
  Variables = Record<string, unknown>,
>(query: TadaDocumentNode<Result, Variables>, variables?: Variables) {
  if (!query) {
    throw new Error('Query is not valid');
  }

  const queryId = generateQueryId(query, variables);

  // One tag per query, whatever the number of DatoCMS Cache Tags. The second
  // tag is the same for every query: `/api/invalidate-all` uses it.
  cacheTag(queryId, EVERY_QUERY_TAG);

  // Keep the entry until the webhook invalidates it
  cacheLife('max');

  const [data, response] = await rawExecuteQuery(query, {
    ...requestOptions(),
    returnCacheTags: true,
    variables,
  });

  /**
   * Converts the cache tags string from the headers into an array of CacheTag
   * type.
   */
  const cacheTags = parseXCacheTagsResponseHeader(
    response.headers.get('x-cache-tags'),
  );

  await storeQueryCacheTags(queryId, cacheTags);

  /**
   * For educational purposes, return the tags and the time of the fetch along
   * with the data. This might not be needed in a real application.
   */
  return { data, cacheTags, cachedAt: new Date().toISOString() };
}

/*
 * 3. REFRESHED EVERY MINUTE
 *
 * Executes a GraphQL query and caches the result with the `minutes` profile
 * of `cacheLife()`, which sets three durations:
 *
 * - `revalidate`, 1 minute: a visit after that still gets the cached result
 *   at once, and makes Next.js fetch a fresh one in the background (the
 *   "stale-while-revalidate" pattern);
 * - `expire`, 1 hour: if nobody visited for that long, the next visitor waits
 *   for the fresh result instead;
 * - `stale`, 5 minutes: how long the router in the browser reuses what it
 *   already has, without asking the server.
 *
 * Use it for content that can lag behind, when the query would otherwise be
 * invalidated too often. A query that sorts or lists a whole model is
 * invalidated every time any record of that model is published. Tagging it
 * like the others would regenerate every page that shows its result.
 *
 * A page can't outlive the shortest-lived entry in its static shell: with this
 * query in the layout, every page is refreshed in the background at most once
 * a minute. That is cheap, because the other queries stay cached.
 *
 * The entry has no Query ID tag and nothing is stored in the database, so the
 * "Cache Tags Invalidation" webhook never touches it.
 */
export async function executeQueryWithTimeBasedCache<
  Result = unknown,
  Variables = Record<string, unknown>,
>(query: TadaDocumentNode<Result, Variables>, variables?: Variables) {
  'use cache';

  cacheLife('minutes');
  cacheTag(EVERY_QUERY_TAG);

  const [data] = await rawExecuteQuery(query, {
    ...requestOptions(),
    variables,
  });

  return { data, cachedAt: new Date().toISOString() };
}

/** Executes a GraphQL query with no caching at all. */
export async function executeQueryWithoutCache<
  Result = unknown,
  Variables = Record<string, unknown>,
>(query: TadaDocumentNode<Result, Variables>, variables?: Variables) {
  const [data] = await rawExecuteQuery(query, {
    ...requestOptions(),
    variables,
  });

  return data;
}

const requestOptions = () => ({
  token: process.env.PUBLIC_DATOCMS_API_TOKEN!,
  // Optional override, used by the E2E test-suite to point the app at a
  // local mock of the Content Delivery API.
  graphqlEndpointUrl: process.env.DATOCMS_GRAPHQL_ENDPOINT,
  excludeInvalid: true,
});

/*
 * Generates a unique identifier for a GraphQL query by building a SHA1 hash
 * of the query itself and its variables.
 *
 * The ID must be deterministic (the same query+variables must produce the same
 * tag on every render, on every server instance, across deployments), because
 * this is the only link between a Next.js cache entry and the rows stored in
 * the database. A hash also keeps the tag well within the 256 character limit
 * of Next.js, regardless of how long the query is.
 *
 * A Vercel preview deployment usually shares the production database, but the
 * webhook only calls production. The branch name keeps the preview's rows
 * apart, so that neither side deletes rows the other still needs.
 */
function generateQueryId<Result = unknown, Variables = Record<string, unknown>>(
  query: TadaDocumentNode<Result, Variables>,
  variables?: Variables,
) {
  const previewBranch =
    process.env.VERCEL_ENV === 'preview'
      ? (process.env.VERCEL_GIT_COMMIT_REF ?? '')
      : '';

  return createHash('sha1')
    .update(print(query))
    .update(JSON.stringify(variables) || '')
    .update(previewBranch)
    .digest('hex');
}

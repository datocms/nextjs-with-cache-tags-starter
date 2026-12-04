import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { fetchAndTagQuery } from '@/lib/fetch-content';
import { graphql } from '@/lib/graphql';
import CacheBoundary, { timeOfDay } from './CacheBoundary';

const PREVIOUS_AND_NEXT_POSTS_QUERY = graphql(`
  query PreviousAndNextPosts($firstPublishedAt: DateTime, $slug: String) {
    previousPost: post(
      orderBy: _firstPublishedAt_DESC
      filter: {
        slug: { neq: $slug }
        _firstPublishedAt: { lt: $firstPublishedAt }
      }
    ) {
      id
      title
      slug
    }
    nextPost: post(
      orderBy: _firstPublishedAt_ASC
      filter: {
        slug: { neq: $slug }
        _firstPublishedAt: { gt: $firstPublishedAt }
      }
    ) {
      id
      title
      slug
    }
  }
`);

type Props = {
  slug: string;
  firstPublishedAt: string | null;
};

/*
 * The links to the previous and the next post.
 *
 * Their query filters posts by a range of dates. DatoCMS can't know in advance
 * which future post will fall in that range, so it tags the query with the
 * whole "post" collection: it is invalidated every time any post is published.
 *
 * These links must be right as soon as a post is published, so a time-based
 * cache won't do. But if their output were part of the static shell, each
 * publication would regenerate every post page.
 *
 * So we keep them out of the shell:
 *
 * - `<Suspense>` leaves a slot in the page, filled with the fallback;
 * - `connection()` tells Next.js to render what follows on each visit, and to
 *   stream it into the slot;
 * - `'use cache: remote'` stores the rendered links in a cache shared by all
 *   server instances, so a visit costs a cache lookup, not a query to DatoCMS.
 *
 * The webhook invalidates that cache entry like any other tagged query. No
 * page is regenerated, because no page contains the links.
 */
export default function PostNavigation(props: Props) {
  return (
    <Suspense fallback={<p aria-busy="true">Loading sibling posts…</p>}>
      <StreamedPostNavigation {...props} />
    </Suspense>
  );
}

async function StreamedPostNavigation(props: Props) {
  // Prerendering stops here: the rest runs on each visit
  await connection();

  return (
    <CacheBoundary
      kind="streamed"
      facts={[`Streamed at ${timeOfDay(new Date().toISOString())}`]}
    >
      <CachedPostNavigation {...props} />
    </CacheBoundary>
  );
}

async function CachedPostNavigation({ slug, firstPublishedAt }: Props) {
  'use cache: remote';

  const { data, cacheTags, cachedAt } = await fetchAndTagQuery(
    PREVIOUS_AND_NEXT_POSTS_QUERY,
    { firstPublishedAt, slug },
  );

  const { previousPost, nextPost } = data;

  return (
    <section data-cached-at={cachedAt}>
      <h2>
        <span
          data-tooltip={`The content of this section is generated with a GraphQL query that also returned these cache tags: "${cacheTags.join(
            ', ',
          )}"`}
          data-placement="bottom"
          data-flexible-content
        >
          Siblings posts
        </span>
      </h2>

      <div className="grid">
        <div>
          Previous:{' '}
          {previousPost ? (
            <Link href={`/posts/${previousPost.slug}`}>
              {previousPost.title}
            </Link>
          ) : (
            '—'
          )}
        </div>
        <div>
          Next:{' '}
          {nextPost ? (
            <Link href={`/posts/${nextPost.slug}`}>{nextPost.title}</Link>
          ) : (
            '—'
          )}
        </div>
      </div>

      <p className="cache-boundary__fact">
        <small>Rendered and cached at {timeOfDay(cachedAt)}</small>
      </p>
    </section>
  );
}

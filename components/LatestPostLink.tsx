import Link from 'next/link';
import { executeQueryWithTimeBasedCache } from '@/lib/fetch-content';
import { graphql } from '@/lib/graphql';
import CacheBoundary, { timeOfDay } from './CacheBoundary';

const LAST_POST_QUERY = graphql(`
  query LastPost {
    lastPost: post(orderBy: _publishedAt_DESC) {
      slug
    }
  }
`);

/*
 * A link to the most recent post, shown by the layout on every page.
 *
 * Its query sorts every post, so DatoCMS tags it with the whole "post"
 * collection, which is invalidated every time any post is published. If we
 * cached it like the other queries, each publication would regenerate every
 * page of the site. A link that can be one hour late is a fair price to avoid
 * that: see `executeQueryWithTimeBasedCache()`.
 */
export default async function LatestPostLink() {
  const { data, cachedAt } =
    await executeQueryWithTimeBasedCache(LAST_POST_QUERY);

  const { lastPost } = data;

  if (!lastPost) return null;

  return (
    <CacheBoundary
      kind="time"
      isFloating
      facts={[`Fetched at ${timeOfDay(cachedAt)}`]}
    >
      <Link href={`/posts/${lastPost.slug}`}>Most recent post</Link>
    </CacheBoundary>
  );
}

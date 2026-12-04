import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import CacheBoundary, { timeOfDay } from '@/components/CacheBoundary';
import ContentImage from '@/components/ResponsiveImage';
import { ResponsiveImage } from '@/fragments/responsive-image';
import { executeQuery, executeQueryWithoutCache } from '@/lib/fetch-content';
import { graphql } from '@/lib/graphql';

const AUTHOR_QUERY = graphql(
  `
    query Author($id: ItemId) {
      author(filter: { id: { eq: $id } }) {
        name
        picture {
          responsiveImage(
            imgixParams: { fm: jpg, fit: crop, w: 2000, h: 1000 }
          ) {
            ...ResponsiveImage
          }
        }
      }
    }
  `,
  [ResponsiveImage],
);

const ALL_AUTHOR_IDS_QUERY = graphql(`
  query AllAuthorIds {
    allAuthors(first: 100) {
      id
    }
  }
`);

type Props = {
  params: Promise<{ id: string }>;
};

/*
 * The authors to prerender at build time. Any other author is rendered on
 * their first visit, and cached from then on.
 */
export async function generateStaticParams() {
  const { allAuthors } = await executeQueryWithoutCache(ALL_AUTHOR_IDS_QUERY);

  return allAuthors.map(({ id }) => ({ id }));
}

/*
 * `params` is only known when someone visits the page, so we read it inside a
 * `<Suspense>` boundary. On the first visit to an author, Next.js sends the
 * fallback, streams the content, and then caches the full page for that URL.
 */
function Page({ params }: Props) {
  return (
    <Suspense fallback={<p aria-busy="true">Loading author…</p>}>
      <Author params={params} />
    </Suspense>
  );
}

async function Author({ params }: Props) {
  const { id } = await params;

  const {
    data: authorData,
    cacheTags: authorTags,
    cachedAt,
  } = await executeQuery(AUTHOR_QUERY, { id });

  const { author } = authorData;

  if (!author) notFound();

  return (
    <CacheBoundary
      kind="tags"
      facts={[
        `Fetched at ${timeOfDay(cachedAt)}`,
        `${authorTags.length} DatoCMS cache tags`,
      ]}
    >
      <article className="grid">
        {author.picture?.responsiveImage && (
          <ContentImage responsiveImage={author.picture.responsiveImage} />
        )}
        <h1>
          <span
            data-tooltip={`The content of this page is generated with a GraphQL query that also returned these cache tags: "${authorTags.join(
              ', ',
            )}"`}
            data-placement="bottom"
            data-flexible-content
          >
            {author.name}
          </span>
        </h1>
      </article>
    </CacheBoundary>
  );
}

export default Page;

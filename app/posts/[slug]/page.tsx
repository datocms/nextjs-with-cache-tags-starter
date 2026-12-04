import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { StructuredText } from 'react-datocms';
import CacheBoundary, { timeOfDay } from '@/components/CacheBoundary';
import PostNavigation from '@/components/PostNavigation';
import ContentImage from '@/components/ResponsiveImage';
import { Content, readContentFragment } from '@/fragments/content';
import { ResponsiveImage } from '@/fragments/responsive-image';
import { executeQuery, executeQueryWithoutCache } from '@/lib/fetch-content';
import { graphql } from '@/lib/graphql';

const CURRENT_POST_QUERY = graphql(
  `
    query CurrentPost($slug: String) {
      currentPost: post(filter: { slug: { eq: $slug } }) {
        title
        content {
          ...Content
        }
        coverImage {
          responsiveImage(
            imgixParams: { fm: jpg, fit: crop, w: 2000, h: 1000 }
          ) {
            ...ResponsiveImage
          }
        }
        _firstPublishedAt
        author {
          id
          name
        }
      }
    }
  `,
  [Content, ResponsiveImage],
);

const ALL_POST_SLUGS_QUERY = graphql(`
  query AllPostSlugs {
    allPosts(first: 100, orderBy: _firstPublishedAt_DESC) {
      slug
    }
  }
`);

type Props = {
  params: Promise<{ slug: string }>;
};

/*
 * The posts to prerender at build time. Any other post is rendered on its
 * first visit, and cached from then on.
 */
export async function generateStaticParams() {
  const { allPosts } = await executeQueryWithoutCache(ALL_POST_SLUGS_QUERY);

  return allPosts.map(({ slug }) => ({ slug }));
}

/*
 * `params` is only known when someone visits the page, so we read it inside a
 * `<Suspense>` boundary. On the first visit to a post, Next.js sends the
 * fallback, streams the content, and then caches the full page for that URL.
 */
function Page({ params }: Props) {
  return (
    <Suspense fallback={<p aria-busy="true">Loading post…</p>}>
      <Post params={params} />
    </Suspense>
  );
}

async function Post({ params }: Props) {
  const { slug } = await params;

  const {
    data: currentPostData,
    cacheTags: currentPostTags,
    cachedAt,
  } = await executeQuery(CURRENT_POST_QUERY, { slug });

  const { currentPost } = currentPostData;

  if (!currentPost) notFound();

  return (
    <>
      <CacheBoundary
        kind="tags"
        facts={[
          `Fetched at ${timeOfDay(cachedAt)}`,
          `${currentPostTags.length} DatoCMS cache tags`,
        ]}
      >
        {currentPost.coverImage?.responsiveImage && (
          <section>
            <ContentImage
              responsiveImage={currentPost.coverImage.responsiveImage}
            />
          </section>
        )}
        <header>
          <h1>
            <span
              data-tooltip={`The content of this page is generated with a GraphQL query that also returned these cache tags: "${currentPostTags.join(
                ', ',
              )}"`}
              data-placement="bottom"
              data-flexible-content
            >
              {currentPost.title}
            </span>
          </h1>
        </header>

        {currentPost.content && (
          <StructuredText
            data={readContentFragment(currentPost.content)}
            renderBlock={({ record }) => {
              switch (record.__typename) {
                case 'ImageBlockRecord':
                  return record.image?.responsiveImage ? (
                    <ContentImage
                      responsiveImage={record.image.responsiveImage}
                    />
                  ) : null;
                default:
                  return null;
              }
            }}
          />
        )}

        {currentPost.author && (
          <p>
            Written by{' '}
            <Link href={`/authors/${currentPost.author.id}`} role="button">
              {currentPost.author.name}
            </Link>
          </p>
        )}
      </CacheBoundary>

      <PostNavigation
        slug={slug}
        firstPublishedAt={currentPost._firstPublishedAt}
      />
    </>
  );
}

export default Page;

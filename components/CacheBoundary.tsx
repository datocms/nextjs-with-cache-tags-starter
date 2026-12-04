import type { ReactNode } from 'react';

/*
 * For educational purposes only: you don't need any of this in a real project.
 *
 * Wraps a part of the page that is cached in one specific way. The label stays
 * hidden until the visitor clicks "Show cache boundaries" (see
 * `CacheBoundariesToggle.tsx`), which draws a box around every boundary.
 */

type Kind = 'shell' | 'tags' | 'time' | 'streamed';

type Boundary = {
  title: string;
  explanation: string;
  docs: { label: string; url: string }[];
};

const BOUNDARIES: Record<Kind, Boundary> = {
  shell: {
    title: 'Static shell',
    explanation:
      'This page is prerendered HTML, served from the CDN without running any code. The output of every cached component is baked into it, so the page is regenerated when one of them is invalidated.',
    docs: [
      {
        label: 'Next.js: Prerendering',
        url: 'https://nextjs.org/docs/app/getting-started/caching#prerendering',
      },
      {
        label: 'Vercel: Partial Prerendering',
        url: 'https://vercel.com/docs/partial-prerendering',
      },
    ],
  },
  tags: {
    title: 'Cached until DatoCMS says so',
    explanation:
      'This content is cached with no expiry and tagged with the ID of its query. When an editor publishes a change, the DatoCMS webhook invalidates only the queries that returned the changed records.',
    docs: [
      {
        label: 'Next.js: cacheTag',
        url: 'https://nextjs.org/docs/app/api-reference/functions/cacheTag',
      },
      {
        label: 'Vercel: Invalidating the CDN cache by tag',
        url: 'https://vercel.com/docs/caching/cdn-cache/purge',
      },
    ],
  },
  time: {
    title: 'Cached for one hour',
    explanation:
      'This query sorts every post, so DatoCMS would invalidate it each time any post is published. It is cached for one hour instead, and the webhook ignores it: the link can lag, but it never makes other pages regenerate.',
    docs: [
      {
        label: 'Next.js: cacheLife',
        url: 'https://nextjs.org/docs/app/api-reference/functions/cacheLife',
      },
      {
        label: 'Vercel: Incremental Static Regeneration',
        url: 'https://vercel.com/docs/incremental-static-regeneration',
      },
    ],
  },
  streamed: {
    title: 'Streamed on every visit, from a shared cache',
    explanation:
      'This part is left out of the static shell and streamed into the page on each visit. Its output comes from a cache shared by all server instances, which the DatoCMS webhook invalidates. Publishing a post refreshes these links without regenerating any page.',
    docs: [
      {
        label: "Next.js: 'use cache: remote'",
        url: 'https://nextjs.org/docs/app/api-reference/directives/use-cache-remote',
      },
      {
        label: 'Vercel: Runtime Cache',
        url: 'https://vercel.com/docs/runtime-cache',
      },
    ],
  },
};

type Props = {
  kind: Kind;
  /** Short facts about this render, e.g. when the content was cached. */
  facts?: string[];
  /** Shows the label as a popover, for boundaries inside tight layouts. */
  isFloating?: boolean;
  children: ReactNode;
};

/** Marks a part of the page with the way it is cached. */
export default function CacheBoundary({
  kind,
  facts = [],
  isFloating = false,
  children,
}: Props) {
  const { title, explanation, docs } = BOUNDARIES[kind];

  return (
    <div
      className={`cache-boundary${isFloating ? ' cache-boundary--floating' : ''}`}
      data-cache-boundary={kind}
    >
      <aside className="cache-boundary__label">
        <strong className="cache-boundary__title">{title}</strong>
        <p>{explanation}</p>
        {facts.length > 0 && (
          <ul className="cache-boundary__facts">
            {facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        )}
        <p>
          {docs.map(({ label, url }, index) => (
            <span key={url}>
              {index > 0 && ' · '}
              <a href={url} target="_blank" rel="noreferrer">
                {label}
              </a>
            </span>
          ))}
        </p>
      </aside>
      {children}
    </div>
  );
}

/** Formats an ISO date as a time of day, for the facts of a boundary. */
export const timeOfDay = (isoDate: string) => `${isoDate.slice(11, 19)} UTC`;

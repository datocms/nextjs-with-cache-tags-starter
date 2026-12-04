'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import styles from './CacheBoundariesOverlay.module.css';

/*
 * For educational purposes only: you don't need any of this in a real project.
 * To remove it, delete `<CacheBoundariesOverlay />` from `app/layout.tsx`.
 *
 * Adds a "Show cache boundaries" button. When it is on, every element of the
 * page that has a `data-cache-boundary` attribute gets a translucent sheet
 * laid over it, which explains how that part of the page is cached.
 *
 * The button and the sheets all live inside the single `<div>` this component
 * renders. The page itself only carries the `data-cache-*` attributes, which
 * do nothing without this component, so showing the sheets never moves it.
 */

type Kind = 'shell' | 'tags' | 'time' | 'streamed';

type Boundary = {
  title: string;
  color: string;
  explanation: string;
  /** The settings behind the mechanism: name, value, and what it does. */
  settings?: [name: string, value: string, effect: string][];
  /** The smallest code that shows the mechanism, trimmed from this project. */
  snippet: string;
  docs: { label: string; url: string }[];
};

const BOUNDARIES: Record<Kind, Boundary> = {
  shell: {
    title: 'Static shell',
    color: '#6b7280',
    explanation:
      'This page is prerendered HTML, served from the CDN without running any code. The output of every cached component is baked into it, so the page is regenerated when one of them is invalidated.',
    snippet: `// next.config.mjs
const nextConfig = { cacheComponents: true };`,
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
    color: '#15803d',
    explanation:
      'This content is cached with no expiry and tagged with the ID of its query. When an editor publishes a change, the DatoCMS webhook invalidates only the queries that returned the changed records.',
    snippet: `async function executeQuery(query) {
  'use cache';
  cacheLife('max');
  cacheTag(queryId);
  return fetchFromDatoCMS(query);
}

// In the webhook:
revalidateTag(queryId, { expire: 0 });`,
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
    title: 'Refreshed every minute',
    color: '#b45309',
    explanation:
      'This query sorts every post, so DatoCMS would invalidate it each time any post is published. So it has no tag: it lives by the clock, with the three durations of the "minutes" profile.',
    settings: [
      [
        'revalidate',
        '1 minute',
        'Older than this: the next visit still gets the cached link at once, and a fresh one is fetched in the background.',
      ],
      [
        'expire',
        '1 hour',
        'No visit for this long: the next visitor waits for the fresh link.',
      ],
      [
        'stale',
        '5 minutes',
        'How long a browser reuses the link it already has, without asking the server.',
      ],
    ],
    snippet: `async function executeQuery(query) {
  'use cache';
  cacheLife('minutes'); // no tag
  return fetchFromDatoCMS(query);
}`,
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
    color: '#7e22ce',
    explanation:
      'This part is left out of the static shell and streamed into the page on each visit. Its output comes from a cache shared by all server instances, which the DatoCMS webhook invalidates. Publishing a post refreshes these links without regenerating any page.',
    snippet: `<Suspense fallback={<Loading />}>
  <Links />
</Suspense>

async function Links() {
  await connection(); // per visit
  return <CachedLinks />;
}

async function CachedLinks() {
  'use cache: remote';
  cacheTag(queryId);
  // ...fetch and render
}`,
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

/** Below this height, a sheet can't hold its text: it hangs under the element. */
const MINIMUM_SHEET_HEIGHT = 140;
/** In rem, like the page's text. Same as `.popover` in the stylesheet. */
const POPOVER_WIDTH = 24;

type Sheet = {
  kind: Kind;
  facts: string[];
  top: number;
  left: number;
  width: number;
  height: number;
};

/** Finds every marked element of the page, and where it is in the document. */
const measureSheets = (): Sheet[] =>
  [...document.querySelectorAll<HTMLElement>('[data-cache-boundary]')].map(
    (element) => {
      const { top, left, width, height } = element.getBoundingClientRect();

      return {
        kind: element.dataset.cacheBoundary as Kind,
        // An element states its own facts, and so can the elements inside it
        // that don't belong to another boundary.
        facts: [
          element,
          ...element.querySelectorAll<HTMLElement>('[data-cache-facts]'),
        ]
          .filter(
            (candidate) =>
              candidate.closest('[data-cache-boundary]') === element,
          )
          .flatMap(({ dataset }) => dataset.cacheFacts?.split('|') ?? []),
        top: top + window.scrollY,
        left: left + window.scrollX,
        width,
        height,
      };
    },
  );

export default function CacheBoundariesOverlay() {
  const [isShowingBoundaries, setIsShowingBoundaries] = useState(false);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [popoverWidth, setPopoverWidth] = useState(0);
  const [lowestSheetBottom, setLowestSheetBottom] = useState(0);
  const overlay = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isShowingBoundaries) return;

    const measure = () => {
      setSheets(measureSheets());
      setPopoverWidth(
        POPOVER_WIDTH *
          Number.parseFloat(
            getComputedStyle(document.documentElement).fontSize,
          ),
      );
    };

    measure();

    // The page changes under the sheets: streamed parts arrive, the visitor
    // follows a link, the window is resized...
    const mutationObserver = new MutationObserver((mutations) => {
      const isPageMutation = mutations.some(
        ({ target }) => !overlay.current?.contains(target),
      );

      if (isPageMutation) measure();
    });
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-cache-boundary', 'data-cache-facts'],
    });

    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(document.body);

    return () => {
      mutationObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, [isShowingBoundaries]);

  // A sheet can be taller than the part of the page it covers, and end below
  // the page: the frame of the shell has to grow to contain them all.
  // biome-ignore lint/correctness/useExhaustiveDependencies: measures the sheets these values lay out
  useLayoutEffect(() => {
    const bottoms = [
      ...(overlay.current?.querySelectorAll('[data-cache-sheet]') ?? []),
    ].map((sheet) => sheet.getBoundingClientRect().bottom + window.scrollY);

    setLowestSheetBottom(Math.max(0, ...bottoms));
  }, [sheets, popoverWidth, isShowingBoundaries]);

  const popovers = sheets.filter(
    ({ kind, height }) => kind !== 'shell' && height < MINIMUM_SHEET_HEIGHT,
  );

  return (
    <div ref={overlay} className={styles.overlay} data-cache-overlay>
      <button
        type="button"
        className={styles.toggle}
        aria-pressed={isShowingBoundaries}
        onClick={() => setIsShowingBoundaries((isShowing) => !isShowing)}
      >
        {isShowingBoundaries
          ? 'Hide cache boundaries'
          : 'Show cache boundaries'}
      </button>

      {isShowingBoundaries &&
        sheets.map(({ kind, facts, top, left, width, height }) => {
          const { title, color, explanation, settings, snippet, docs } =
            BOUNDARIES[kind];
          const isPopover = popovers.some(
            (popover) => popover.top === top && popover.left === left,
          );

          // Keeps the text of a sheet clear of a popover that hangs over it.
          const coveredWidth = Math.max(
            0,
            ...popovers
              .filter(
                (popover) =>
                  !isPopover &&
                  top < popover.top + popover.height + 300 &&
                  top + height > popover.top,
              )
              .map(
                (popover) =>
                  left + width - (popover.left + popover.width - popoverWidth),
              ),
          );

          const label = (
            <>
              <strong className={styles.title} data-cache-overlay-title>
                {title}
              </strong>
              <p>{explanation}</p>
              {settings && (
                <table className={styles.settings}>
                  <tbody>
                    {settings.map(([name, value, effect]) => (
                      <tr key={name}>
                        <th scope="row">
                          <code>{name}</code>
                          <br />
                          {value}
                        </th>
                        <td>{effect}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <pre className={styles.snippet}>
                <code>{snippet}</code>
              </pre>
              {facts.length > 0 && (
                <ul className={styles.facts}>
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
            </>
          );

          // The shell contains everything: a frame goes around the whole
          // page, and its sheet goes right below that frame.
          if (kind === 'shell') {
            return (
              <aside
                key={kind}
                className={styles.frame}
                style={
                  {
                    '--cache-color': color,
                    top,
                    left,
                    width,
                    height: Math.max(height, lowestSheetBottom - top + 16),
                  } as React.CSSProperties
                }
              >
                <div className={`${styles.sheet} ${styles.framed}`}>
                  {label}
                </div>
              </aside>
            );
          }

          return (
            <aside
              key={`${kind}-${top}-${left}`}
              className={isPopover ? styles.outline : styles.sheet}
              data-cache-sheet={isPopover ? undefined : ''}
              style={
                {
                  '--cache-color': color,
                  top,
                  left,
                  width,
                  minHeight: height,
                  paddingRight:
                    coveredWidth > 0 ? coveredWidth + 16 : undefined,
                } as React.CSSProperties
              }
            >
              {isPopover ? (
                <div
                  className={`${styles.sheet} ${styles.popover}`}
                  data-cache-sheet=""
                >
                  {label}
                </div>
              ) : (
                label
              )}
            </aside>
          );
        })}
    </div>
  );
}

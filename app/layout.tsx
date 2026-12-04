import type { Metadata } from 'next';
import Link from 'next/link';

import '@picocss/pico/css/pico.min.css';
import './globals.css';

import CacheBoundariesToggle from '@/components/CacheBoundariesToggle';
import CacheBoundary from '@/components/CacheBoundary';
import LatestPostLink from '@/components/LatestPostLink';

/*
 * With Cache Components, Next.js prerenders every page into a "static shell":
 * the HTML of everything that is static or cached with `'use cache'`. The
 * shell is served with no code execution, until one of the cached entries it
 * contains is invalidated or expires.
 *
 * Each part of a page picks its own way of being cached. Click "Show cache
 * boundaries" on any page to see which one, and read `lib/fetch-content.ts`.
 */

export const metadata: Metadata = {
  title: 'DatoCMS starter: a blog example',
  description: 'Featuring DatoCMS React components, cache tags and more',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <CacheBoundary kind="shell">
          <header className="container">
            <nav>
              <ul>
                <li>
                  <strong>DatoCMS starter: a blog example</strong>
                </li>
              </ul>
              <ul>
                <li>
                  <Link href="/">Home</Link>
                </li>
                <li>
                  <LatestPostLink />
                </li>
              </ul>
            </nav>
          </header>
          <main className="container">{children}</main>
          <footer className="container">
            <hr />
            <p>
              Click <strong>Show cache boundaries</strong> to see how each part
              of this page is cached, and when it was last fetched.
            </p>
          </footer>
        </CacheBoundary>
        <CacheBoundariesToggle />
      </body>
    </html>
  );
}

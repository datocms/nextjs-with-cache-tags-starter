import { expect, type Page, test } from '@playwright/test';
import { e2eConfig } from './config.ts';
import { cacheTagsInTooltip, mockCda, settle, visit } from './helpers.ts';

/*
 * A page starts streaming its static shell before it knows if the record
 * exists, so the status is already 200 when `notFound()` runs. Next.js then
 * shows the not-found page and tells search engines not to index it.
 */
const expectNotFoundPage = async (page: Page) => {
  await expect(page.getByText('This page could not be found')).toBeVisible();
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
    'content',
    'noindex',
  );
};

test.beforeAll(async ({ request }) => {
  // Start from the pristine content and a fully invalidated cache.
  await mockCda.reset();
  await request.post('/api/invalidate-all', {
    headers: { 'Webhook-Token': e2eConfig.webhookToken },
  });
});

test.describe('homepage', () => {
  test('lists the three most recent posts, newest first', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle('DatoCMS starter: a blog example');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Recently published',
    );

    const links = page.locator('main ul li a');
    await expect(links).toHaveText([
      'Fourth post',
      'Third post',
      'Second post',
    ]);
    await expect(links.nth(0)).toHaveAttribute('href', '/posts/fourth-post');
    await expect(page.locator('main ul li small').first()).toHaveText(
      new Date('2024-04-01T10:00:00Z').toDateString(),
    );
  });

  test('links to the most recent post from the navigation', async ({
    page,
  }) => {
    await page.goto('/');

    const link = page.getByRole('link', { name: 'Most recent post' });
    await expect(link).toHaveAttribute('href', '/posts/fourth-post');

    await link.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Fourth post',
    );
  });

  test('exposes the DatoCMS cache tags returned by its queries', async ({
    page,
  }) => {
    await page.goto('/');

    expect(
      await cacheTagsInTooltip(page, 'main h1 span[data-tooltip]'),
    ).toEqual([
      'site',
      'post-list',
      'post:post-4',
      'post:post-3',
      'post:post-2',
    ]);
  });

  test('explains how each part of the page is cached, on demand', async ({
    page,
  }) => {
    await visit(page, '/posts/second-post');

    const titles = page.locator('[data-cache-overlay-title]');
    await expect(titles).toHaveCount(0);

    const heading = page.getByRole('heading', { name: 'Siblings posts' });
    const positionBefore = await heading.boundingBox();

    await page.getByRole('button', { name: 'Show cache boundaries' }).click();

    await expect(titles).toHaveText([
      'Static shell',
      'Refreshed every minute',
      'Cached until DatoCMS says so',
      'Streamed on every visit, from a shared cache',
    ]);
    for (const title of await titles.all()) await expect(title).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Vercel: Runtime Cache' }),
    ).toBeVisible();
    await expect(page.getByText(/^Rendered and cached at /)).toBeVisible();

    // The sheets are overlays, all inside the one element of the component:
    // they must not move the content of the page.
    expect(await heading.boundingBox()).toEqual(positionBefore);
    await expect(page.locator('[data-cache-overlay] > aside')).toHaveCount(4);

    await page.getByRole('button', { name: 'Hide cache boundaries' }).click();
    await expect(titles).toHaveCount(0);
  });
});

test.describe('post page', () => {
  test('renders the post with cover, content, image block and author', async ({
    page,
  }) => {
    await page.goto('/posts/second-post');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Second post',
    );

    // Cover image + the image block inside the Structured Text field
    const pictures = page.locator('main picture');
    await expect(pictures).toHaveCount(2);
    await expect(pictures.first().locator('img')).toHaveAttribute(
      'alt',
      'second-cover alt text',
    );

    await expect(
      page.locator('main p', { hasText: 'Body of the second post.' }),
    ).toBeVisible();

    // The author link is styled as a button (`role="button"`).
    const authorLink = page.locator('main a[href="/authors/author-1"]');
    await expect(authorLink).toHaveText('Jane Doe');

    expect(
      await cacheTagsInTooltip(page, 'main h1 span[data-tooltip]'),
    ).toEqual(['site', 'post:post-2', 'author:author-1']);
  });

  test('links to the previous and next posts', async ({ page }) => {
    await page.goto('/posts/second-post');

    const siblings = page.locator('main .grid > div');
    await expect(siblings.nth(0)).toContainText('Previous:');
    await expect(siblings.nth(0).getByRole('link')).toHaveText('First post');
    await expect(siblings.nth(0).getByRole('link')).toHaveAttribute(
      'href',
      '/posts/first-post',
    );
    await expect(siblings.nth(1)).toContainText('Next:');
    await expect(siblings.nth(1).getByRole('link')).toHaveText('Third post');
    await expect(siblings.nth(1).getByRole('link')).toHaveAttribute(
      'href',
      '/posts/third-post',
    );
  });

  test('handles posts without previous sibling, cover or author', async ({
    page,
  }) => {
    await page.goto('/posts/first-post');
    await expect(page.locator('main .grid > div').nth(0)).toHaveText(
      /Previous:\s*—/,
    );

    await page.goto('/posts/third-post');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Third post',
    );
    await expect(page.locator('main picture')).toHaveCount(0);
    await expect(page.getByText('Written by')).toHaveCount(0);
  });

  test('shows the not-found page for unknown posts', async ({ page }) => {
    await page.goto('/posts/does-not-exist');

    await expectNotFoundPage(page);
  });
});

test.describe('author page', () => {
  test('renders the author name and picture', async ({ page }) => {
    await page.goto('/authors/author-1');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Jane Doe',
    );
    await expect(page.locator('main picture img')).toHaveAttribute(
      'alt',
      'jane alt text',
    );

    expect(
      await cacheTagsInTooltip(page, 'main h1 span[data-tooltip]'),
    ).toEqual(['site', 'author:author-1']);
  });

  test('shows the not-found page for unknown authors', async ({ page }) => {
    await page.goto('/authors/nobody');

    await expectNotFoundPage(page);
  });
});

test.describe('browser health', () => {
  test('pages load without console errors, page errors or failed requests', async ({
    page,
  }) => {
    const issues: string[] = [];

    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        issues.push(`console.${message.type()}: ${message.text()}`);
      }
    });
    page.on('pageerror', (error) => issues.push(`pageerror: ${error.message}`));
    page.on('requestfailed', (request) => {
      const errorText = request.failure()?.errorText;

      // The router aborts the data requests of a page when the visitor
      // leaves it, e.g. the stream of its sibling links. That is harmless.
      if (errorText === 'net::ERR_ABORTED' && request.url().includes('_rsc='))
        return;

      issues.push(`requestfailed: ${request.url()} ${errorText}`);
    });
    page.on('response', (response) => {
      if (response.status() >= 400)
        issues.push(`http ${response.status()}: ${response.url()}`);
    });

    await visit(page, '/');
    await visit(page, '/posts/second-post');
    await visit(page, '/authors/author-1');

    // Client-side navigations too (hydration, prefetching, RSC payloads).
    await visit(page, '/');
    await page.getByRole('link', { name: 'Most recent post' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Fourth post',
    );
    await page.locator('main a[href="/authors/author-1"]').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Jane Doe',
    );
    await settle();

    expect(issues).toEqual([]);
  });
});

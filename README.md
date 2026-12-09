<!--datocms-autoinclude-header start-->

<a href="https://www.datocms.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://www.datocms.com/brand/datocms-wordmark-white.svg"><img src="https://www.datocms.com/brand/datocms-wordmark-dark.svg" height="40" alt="DatoCMS"></picture></a>

[Visit the DatoCMS homepage](https://www.datocms.com) or see [What is DatoCMS?](#what-is-datocms)

---

<!--datocms-autoinclude-header end-->

# Next.js + DatoCMS Cache Tags

Everything you need to know to build a Next.js project powered by DatoCMS Cache Tags to achieve the perfect balance of performance, efficiency, and real-time updates.

<img src="https://github.com/datocms/nextjs-with-cache-tags-starter/raw/main/images/browser.png" />

## Table of Contents

- [Table of Contents](#table-of-contents)
- [Getting Started](#getting-started)
  - [Step 1: Clone the DatoCMS project](#step-1-clone-the-datocms-project)
  - [Step 2: Environment variables](#step-2-environment-variables)
      - [`PUBLIC_DATOCMS_API_TOKEN`](#public_datocms_api_token)
      - [`WEBHOOK_TOKEN`](#webhook_token)
      - [`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`](#turso_database_url-turso_auth_token)
  - [Step 3: Install dependencies and download the DatoCMS GraphQL Schema](#step-3-install-dependencies-and-download-the-datocms-graphql-schema)
  - [Step 4: Run development server](#step-4-run-development-server)
- [Testing](#testing)
  - [Unit tests](#unit-tests)
  - [End-to-end tests](#end-to-end-tests)
  - [End-to-end tests against the real project](#end-to-end-tests-against-the-real-project)
- [Deployment](#deployment)
- [Useful resources to navigate the code](#useful-resources-to-navigate-the-code)
  - [Execution of GraphQL queries](#execution-of-graphql-queries)
  - ["Cache Tags Invalidation" webhook](#cache-tags-invalidation-webhook)

## Getting Started

### Step 1: Clone the DatoCMS project

Start by pressing this button to create a new project on DatoCMS containing the data expected by this project:

[![Clone DatoCMS project](https://dashboard.datocms.com/clone/button.svg)](https://dashboard.datocms.com/clone?projectId=23796&name=Next.js+%2B+Cache+Tags)

### Step 2: Environment variables

Use `.env.local.example` file as a starting point:

```bash
cp .env.local.example .env.local
```

Now open `.env.local` and start populating the variables:

##### `PUBLIC_DATOCMS_API_TOKEN`

The "GraphQL API Token" from the DatoCMS project you just created. [Learn to find/create an API token](https://www.datocms.com/docs/content-delivery-api/authentication).

##### `WEBHOOK_TOKEN`

Any secure random string. It will be used to authenticate the webhook requests that come from DatoCMS.

##### `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`

Simply click the following button to create and initialize a Turso database with the expected schema (sign up or log in to Turso is required):

[![Create a database with Turso](https://sqlite.new/button)](https://sqlite.new?dump=https%3A//raw.githubusercontent.com/datocms/nextjs-with-cache-tags-starter/main/schema.sql)

Copy the database URL and use it to fill the `TURSO_DATABASE_URL` environment variable.

Also create a token for the database, with no expiration and read/write permissions: copy and use it for the `TURSO_AUTH_TOKEN` variable.

We selected Turso because it's an incredibly cost-effective solution and is compatible with any hosting service. However, any other storage solution would be just as effective due to the simplicity of the saved data.

### Step 3: Install dependencies and download the DatoCMS GraphQL Schema

This project requires Node.js 20.9 or newer (see `.nvmrc`). Simply run `npm install` (or the equivalent command for your package manager of choice): a `schema.graphql` will be generated. If `PUBLIC_DATOCMS_API_TOKEN` is not set (i.e. in CI), the committed `schema.graphql` is kept as-is.

### Step 4: Run development server

Now you can run the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Testing

### Unit tests

[Vitest](https://vitest.dev/) covers the building blocks in isolation: the cache tags parser, the query ID generation of `executeQuery()`, the Turso data layer (run against a throw-away, file-backed libSQL database) and the three route handlers:

```bash
npm test
```

### End-to-end tests

[Playwright](https://playwright.dev/) builds and serves the app in production mode against a local mock of the DatoCMS Content Delivery API (`e2e/mock-cda/`) and a file-backed libSQL database, so no secrets are needed and the suite runs in CI (see `.github/workflows/ci.yml`). Besides checking that every page renders, it exercises the whole cache tags loop: it edits the mocked content, fires the "Cache Tag Invalidation" webhook and verifies that only the affected pages get re-generated.

```bash
npx playwright install chromium # first time only
npm run test:e2e
```

### End-to-end tests against the real project

The same kind of checks can run against the DatoCMS project and Turso database configured in `.env.local`. The invalidation round-trip additionally edits (and restores) the title of a post, which requires a full-access `DATOCMS_CMA_TOKEN` in `.env.local`:

```bash
npm run test:e2e:live
```

## Deployment

The project runs smoothly on both Vercel and Netlify. Just make sure to set the environment variables as previously explained. For your convenience, you can deploy the project on Vercel using this button:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fdatocms%2Fnextjs-with-cache-tags-starter&env=PUBLIC_DATOCMS_API_TOKEN,WEBHOOK_TOKEN,TURSO_DATABASE_URL,TURSO_AUTH_TOKEN&envDescription=Please%20fill%20in%20the%20following%20information&envLink=https%3A%2F%2Fgithub.com%2Fdatocms%2Fnextjs-with-cache-tags-starter%3Ftab%3Dreadme-ov-file%23step-2-environment-variables)

**Important:** Once the site is deployed and you know the final domain, you need to set up a ["Invalidate cache tag" webhook](https://www.datocms.com/docs/content-delivery-api/cache-tags#step-3-implement-the-invalidate-cache-tag-webhook) on your DatoCMS project, configured like this:

* URL: https://`<YOUR-DOMAIN>`/api/invalidate-cache-tags
* Custom headers: `Webhook-Token: <YOUR_WEBHOOK_TOKEN>`
* Trigger:
  * Entity: Content Delivery API Cache Tags
  * Events: Invalidate

<img src="https://github.com/datocms/nextjs-with-cache-tags-starter/raw/main/images/webhook.png" width="500" />

## Useful resources to navigate the code

This repository aims to demonstrate how you can selectively invalidate the Next.js cache when receiving DatoCMS Cache Tags invalidation events. Before exploring this repository, it's very useful to understand the general concepts behind Cache Tags:

- DatoCMS Cache Tags: [Announcement](https://www.datocms.com/blog/introducing-datocms-cache-tags), [Documentation](https://www.datocms.com/docs/content-delivery-api/cache-tags)
- Cache Tags with Next.js: [Guide](https://www.datocms.com/docs/next-js/using-cache-tags)

The code essentially consists of two parts that are strongly interdependent:

### Execution of GraphQL queries

The [`executeQuery()` function](https://github.com/datocms/nextjs-with-cache-tags-starter/blob/main/lib/fetch-content.ts#L20) is responsible for executing a GraphQL query using the DatoCMS Content Delivery API and caching the result. To support cache invalidation, the request is tagged with a unique identifier in the Next.js Data Cache.

The mapping between the unique identifier of the query, and the DatoCMS Cache Tags returned in the response is stored in Turso. We use a [simple table](https://github.com/datocms/nextjs-with-cache-tags-starter/blob/main/schema.sql) made up of just two columns:

* `query_id` (TEXT): A unique identifier for the query, used to tag the request;
* `cache_tag` (TEXT): The actual cache tag returned by the query.

You can switch the storage option from Turso to other options by adjusting the code in [`lib/database.ts`](https://github.com/datocms/nextjs-with-cache-tags-starter/blob/main/lib/database.ts).

### "Cache Tags Invalidation" webhook

The [route handler `/api/invalidate-cache-tags`](https://github.com/datocms/nextjs-with-cache-tags-starter/blob/main/app/api/invalidate-cache-tags/route.ts) receives ["Cache Tag Invalidation" events from a DatoCMS webhook](https://www.datocms.com/docs/content-delivery-api/cache-tags#step-3-implement-the-invalidate-cache-tag-webhook) and is responsible for invalidating every cached GraphQL query that is linked to those tags.

Since the `executeQuery()`:

- Tags each GraphQL request with a unique ID in the Next.js Data Cache, and
- Saves the "Query ID <-> Cache Tags" mapping on a Turso database...

The endpoint can find in the database the query IDs associated with the received tags, and use `revalidateTag()` to invalidate the relevant requests. Since Next.js 16 the function requires a cache-life profile: the endpoint passes `{ expire: 0 }` so that the entries expire immediately, and the next request to any affected page re-generates it.

<!--datocms-autoinclude-footer start-->

---

# What is DatoCMS?

<a href="https://www.datocms.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://www.datocms.com/brand/datocms-wordmark-white.svg"><img src="https://www.datocms.com/brand/datocms-wordmark-dark.svg" height="40" alt="DatoCMS"></picture></a>

[DatoCMS](https://www.datocms.com/) is a headless CMS for the modern web. Trusted by 25,000+ businesses, agencies, and individuals, it gives your team one place to manage content and ship it to any website, app, or device via API.

**New here?** [Get started](https://dashboard.datocms.com/signup) and read the [documentation](https://www.datocms.com/docs). Stuck? Ask the [community](https://community.datocms.com/). To see what’s new, read the [product updates](https://www.datocms.com/product-updates).

**Building with AI:** [agent skills](https://www.datocms.com/docs/agent-skills) turn coding assistants (Claude Code, Cursor) into expert DatoCMS developers, with full read and write access through the CLI. No local terminal? Use the [MCP server](https://www.datocms.com/docs/mcp-server).

**Talking to DatoCMS from code:**
- [Content Delivery API](https://www.datocms.com/docs/content-delivery-api) (CDA): the fast, read-only GraphQL API that your website or app uses to fetch published content.
- [Content Management API](https://www.datocms.com/docs/content-management-api) (CMA): the REST API that creates and updates content, models, and project settings, for scripts, migrations, and integrations.
- [CLI](https://www.datocms.com/docs/cli): the terminal tool for schema migrations, and for imports from Contentful and WordPress.

**Framework guides:** recipes that go from start to end for fetching content, rendering Structured Text, optimizing images and video, handling SEO, and setting up live preview with visual editing in [Next.js](https://www.datocms.com/docs/next-js), [Nuxt](https://www.datocms.com/docs/nuxt), [Svelte](https://www.datocms.com/docs/svelte), and [Astro](https://www.datocms.com/docs/astro).

**Want a head start?** Browse our [starter projects](https://www.datocms.com/starters): sites that are ready to deploy, for the popular frameworks.


<!--datocms-autoinclude-footer end-->

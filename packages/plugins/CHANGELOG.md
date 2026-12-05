# @jpmorganchase/mosaic-plugins

## 1.0.0-beta.100

### Minor Changes

- 66d64c6: Add optional public-path scopes to LlmsTxtPlugin. Preserve the global page index and corpus while generating nested llms.txt and llms-full.txt artifacts, selecting the most-specific index for page discovery, deduplicating aliases and reconciling removed scopes.
  
  Expose a lightweight discovery manifest and server loader, serve allowlisted scoped indexes in active and snapshot modes, and add Markdown Link headers with bounded refresh behavior. The reference site renders canonical HTML discovery links and copies/cleans nested artifacts for static exports.
  
  Add an optional afterSourceRemove plugin hook so LLM artifacts are also reconciled when a running source stops or exits, including the last source. Existing plugin update hooks are not replayed during removal.
  
  Preserve authored public Markdown assets in server builds and serve canonical root-page Markdown at `/.md`, matching its discovery URL; `llms.txt` lists that page first, under its own title rather than an `Undefined` section. Generated public Markdown copies are retained only for static exports.
  
  Normalize trailing slashes in canonical page routes during publication and when reading older generated artifacts, without letting one trailing-slash route invalidate unrelated pages. Omit ambiguous routes after normalization.
  
  Normalize LlmsTxtPlugin's `siteUrl` by trimming it, lower-casing its scheme and host and removing trailing slashes, and reject values that aren't http(s) URLs without credentials, a query or a fragment. The handler ignores an invalid `siteUrl` in an older manifest, with a warning, instead of making every Markdown page unavailable.

### Patch Changes

- 9b141a0: Serve encoded document URLs in active mode and preserve the backing folder's shared configuration when filenames contain punctuation. Encode reserved characters in sitemap and canonical links so they address the intended documents.
- 7d97877: Give agents more to work with in each page's Markdown.
  
  - `LlmsTxtPlugin` adds `lastModified` to the frontmatter when the page's source knows it, and copies the frontmatter fields named in the new `frontmatterFields` option, such as `version` or `tags`.
  - With `siteUrl`, links and images in the page body include the site's origin, as the links in `llms.txt` already do.
  - `createLlmsHandler` adds `rel="canonical"` for the HTML page to each Markdown response's `Link` header.
- 348fdc2: Remove stopped sources from the live search index. Preserve both the introduction
  and sections whose heading does not generate a usable anchor.
- Updated dependencies [66d64c6]
- Updated dependencies [e5a2554]
  - @jpmorganchase/mosaic-types@1.0.0-beta.100
  - @jpmorganchase/mosaic-schemas@1.0.0-beta.100

## 1.0.0-beta.99

### Major Changes

- 97827d1: Require Node.js 24 or later. Node.js 22 is no longer supported. `@jpmorganchase/mosaic-from-http-request` no longer depends on the `AbortController` and `EventTarget` polyfills, because Node.js provides both.
- 97827d1: Migrate the built-in header to section-level search and retire the legacy Fuse search path.
  
  Server sites query `/api/search`; static exports lazily load `search-records.json` and the existing browser search engine. Results include section links, loading/error states, safe text highlighting, and protection against stale responses. `SearchProvider` configures server/browser mode, custom endpoints, namespace preference, and disabling search independently of the page store.
  
  `SearchIndexPlugin` now emits only records. Remove its legacy `keys`, `relevancy`, `maxLineLength`, and `maxLineCount` options, and regenerate existing snapshots. `getSearchData`, `useSearchIndex`, the store's search types/fields, and the unused header search fields are removed. Replace them with `SearchProvider`, `createSearchHandler`, or `createSearchIndex`. The reference site no longer loads legacy search data into its namespace/404 stores and cleans up previously generated legacy public assets.

### Minor Changes

- 97827d1: Fail snapshot builds before writing content or a generation identity when plugins record errors, preserving source, plugin, lifecycle and original diagnostics across worker boundaries.
  
  Fix portable SearchProvider declarations and expose browser index policies and browser/server query limits. Export the typed search context for custom controls.
  
  Include the dependencies referenced by public Mosaic types in the published manifest, including the glob declaration types needed by strict external consumers.
  
  Export the sidebar tree builder with sorting and page/group metadata hooks, allowing consumers to own persistence without copying traversal. Preserve nested groups, independent group priorities and status badges.
- 168391e: Replace `fast-glob` with `tinyglobby`, which drops `micromatch` and `braces` (SNYK-JS-BRACES-19963945) from Mosaic's runtime dependencies. Globs match the same files as before. The `glob` methods on `IFileAccess` and `IVolume` now take `tinyglobby` options and return `string[]`; fast-glob-only options such as `stats` and `objectMode` are no longer accepted.

### Patch Changes

- 0c4d822: Migrate the Mosaic site from Next.js Pages Router to App Router (React Server Components, Auth.js v5, server-compiled MDX, optional static export)
  
  ## What changed
  
  The reference Mosaic site (`@jpmorganchase/mosaic-site`) and the shared
  packages it depends on have been ported from the Next.js Pages Router to
  the App Router. Pages-Router-only APIs in the shared packages have been
  removed, and a new static-export build target has been added.
  
  ### Breaking changes
  
  **`@jpmorganchase/mosaic-site-middleware` — major**
  
  - **The Pages Router middleware chain is removed.** `withMosaicMode`,
    `withMDXContent`, `withSharedConfig`, `withSearchIndex`, `withSession`,
    `middlewarePresets`, `createMiddlewareRunner` and the
    `fromGetServerSidePropsContext` adapter are gone.
  - **Replaced by cached loaders** that App Router routes call directly
    (in parallel): `getMdxRaw`, `getSharedConfig`,
    `getMdxRawSource`, `getTagSuggestions`, `loadSitemap` and
    `resolveMosaicMode`. Each is deduplicated per request with
    `React.cache` and cached across requests with `unstable_cache`, tagged
    `MOSAIC_CONTENT_CACHE_TAG` (also exported from the side-effect-free
    `@jpmorganchase/mosaic-site-middleware/cache-tags` subpath).
  - **MDX is compiled with `serializeMdxForClient`** (built on
    `next-mdx-remote-client/serialize`, with server-side shiki
    highlighting). It returns a JSON-safe `{ compiledSource, frontmatter, scope }` payload that a client `<MDXClient />` renders.
  
  **`@jpmorganchase/mosaic-site-components` — major**
  
  - **`Body` removed.** Render MDX with a renderer from
    `createMdxRenderer({ components })` fed by `serializeMdxForClient`.
    See `packages/site/src/app/[...route]/BodyServer.tsx` and
    `MdxComponents.ts` for the reference implementation.
  - **`Document` removed.** App Router has no `_document.tsx`; the file
    was transitively pulling `next/document` and breaking App Router
    builds. Inline what you need into your `app/layout.tsx`.
  - **Subpath exports widened** (`./*`) so consumers can deep-import
    individual modules (e.g.
    `@jpmorganchase/mosaic-site-components/Metadata`) without paying for
    the full bundle.
  
  **`@jpmorganchase/mosaic-layouts` — major**
  
  - **`useIsLoading` hook removed.** `router.events` no longer exists in
    the App Router.
  - **`Fade` component removed** (was only consumed by `LayoutBase` via
    `useIsLoading`).
  - **`Edit` layout** is selected by `LayoutProvider` from the edit mode
    instead of reacting to `router.events.routeChangeStart`.
  
  ### Non-breaking additions
  
  **`@jpmorganchase/mosaic-site` (App Router cut-over)**
  
  - New file tree under `src/app/` (`layout.tsx`, `providers.tsx`,
    `[...route]/page.tsx`, `not-found.tsx`, `error.tsx`, `robots.ts`,
    `sitemap.ts`, `api/auth/[...nextauth]/route.ts`,
    `api/revalidate/route.ts`).
  - The editor's preview compile and save are Server Actions
    (`previewAction.ts`, `persistAction.ts`), replacing the
    `/api/content/preview` route and the browser-side workflows WebSocket.
  - **Auth.js v5** wiring in `src/auth.ts` (`handlers`, `auth`, `signIn`,
    `signOut`), replacing `next-auth` v4. `AUTH_SECRET` is required when
    auth is enabled; `NEXTAUTH_SECRET` continues to work as a fallback.
  - **Static-export build target.** `yarn build:static:file` produces a
    fully-static `out/` directory servable from any CDN with no Node
    runtime. Gated behind `MOSAIC_OUTPUT=export` and
    `MOSAIC_MODE=snapshot-file`.
  - **`next.config.js`** refactored into `baseConfig` / `dynamicOnlyConfig`
    / `exportConfig`.
  
  **`@jpmorganchase/mosaic-cli` — patch**
  
  - New `revalidateNotifier`: when `MOSAIC_REVALIDATE_URL` and
    `MOSAIC_REVALIDATE_SECRET` are set, the CLI's `serve` command POSTs to
    the site's `/api/revalidate` whenever a source emits an update, so
    tagged caches are flushed automatically. No-op when the env vars are
    absent.
  
  ## Benefits
  
  - **Parallel data loading.** Frontmatter, shared config and the search
    index are resolved in parallel rather than serially through
    `getServerSideProps`, and identical reads collapse onto one fetch.
  - **Server-side MDX work.** Parsing, compiling and syntax highlighting
    run on the server; the browser only evaluates the compiled page.
  - **Static export** unlocks CDN-only deployments (S3 + CloudFront,
    nginx, …). A reference Docker image lives at
    `examples/docker/static-export/`.
  - **Revalidate notifier** keeps sites' caches fresh when sources push
    updates.
  - **Node 24** across all in-repo Dockerfiles.
  
  ## Migration guide
  
  1. Replace `pages/_app.tsx` with `app/layout.tsx` + `app/providers.tsx`
     (`'use client'`). Mount `<SessionProvider>` without a server-resolved
     session.
  2. Replace `pages/[...route].tsx` with `app/[...route]/page.tsx`, calling
     the `@jpmorganchase/mosaic-site-middleware` loaders.
  3. Replace every `from 'next/router'` import with `next/navigation` and
     mark the file `'use client'`.
  4. Convert `pages/api/*.ts` to `app/api/*/route.ts`.
  5. Add `AUTH_SECRET` to your env if you enable Auth.js.
  
  The full guide, including environment variable and CLI changes, is in
  `docs/getting-started/migrate-to-app-router.mdx`.
  
  For static-export deployments, see
  `docs/configure/modes/static-export.mdx`.
- 97827d1: Clearer CLI and plugin diagnostics
  
  - `mosaic serve` now prints why it couldn't listen, with the host and
    port, instead of exiting silently through the disabled Fastify logger.
  - `FragmentPlugin` keeps expanding fragments after a page it can't parse,
    then reports every failing page in one error. Previously the first bad
    page stopped fragments expanding in every page after it. Its warnings
    also name the page that contains the bad directive.
  - The core plugin runner names the page when a plugin error carries one.
  - The Sidebar warning says why a folder has no grouping: it has no pages,
    its pages are all in subfolders, or every page directly in it sets
    `sidebar.exclude: true`.
- 97827d1: Keep excluded sidebar index pages as structural metadata so visible descendants still receive navigation. Exclusion hides the page link while preserving group labels, priorities, and sort configuration. Prune empty groups, produce an empty sidebar safely when every page is excluded, and sort descendants through single-child groups. Previous/next navigation includes only visible pages.
- 97827d1: Preserve legacy YAML numeric scalar values when reading and saving existing front matter, and select the configured HTTPS proxy after each link-check redirect.
- 97827d1: Keep table-of-contents and search anchors aligned with rendered MDX headings.
  Resolve actual `meta` expressions while preserving inline code and escaped text,
  omit other expressions from heading ids, and rebuild duplicate-heading ids when
  references in headings outside the displayed TOC range resolve.
  
  Search every frontmatter field configured with `records.fields`. Custom fields
  rank alongside body text, while `description` and `keywords` keep their existing
  ranking. Custom fields also provide a snippet when the page has no body text or
  description.
- 97827d1: Serve the docs as Markdown for agents
  
  The new `LlmsTxtPlugin`, in the default config, writes `llms.txt` (an index
  of the pages), `llms-full.txt` (every page in one file) and
  `markdown-pages.json` (each page as Markdown, with frontmatter). MDX is
  converted to plain Markdown: `{meta.*}` expressions are resolved, `Callout`
  becomes a quote, other components are replaced with their children, and
  relative links are made absolute. Sites convert their own components with the
  `componentsModulePath` option, and leave pages out with `exclude` or
  `llms: { exclude: true }` frontmatter.
  
  `createLlmsHandler()` from `@jpmorganchase/mosaic-site-middleware` is a route
  handler that serves these files from the snapshot or the active-mode content
  server. The reference site serves `/llms.txt`, `/llms-full.txt` and
  `/<page>.md`, and a page's own URL to requests that accept `text/markdown`.
- 2ecdf25: Join sitemap entries from multiple sources without inserting commas into the XML urlset. Empty source batches now leave only whitespace between URL elements.
  
  Add optional sitemap-only `exclude` glob patterns so internal data records can remain available to other plugins without creating broken public sitemap URLs.
- 97827d1: Keep each source generation's pages and configuration together during publication, propagate failed file reads and permit retry, and start workers when parent memory settings are configured. Correct default page filtering and shared-config ancestry so sibling or unrelated folders do not inherit settings. Resolve raw editor reads from the scoped content owner and support search configurations with match metadata disabled.
- 915b9ae: Fix request timeouts, background work that failed silently, snapshot cleanup, and editor capability spoofing
  
  - **`requestTimeout` now works** for the HTTP, Readme, Storybook and Figma
    sources. rxjs `fromFetch` replaced the Request's own abort signal, so the
    timeout was ignored and a hung endpoint stalled the source. `fromHttpRequest`
    takes a new `{ timeout }` option. It starts a fresh timer for every request,
    including each scheduled poll, and covers reading the response body.
  - **Symlinks are applied before the source update continues.** Core no longer
    starts symlink creation without awaiting it, so `afterUpdate` plugins see
    every alias, and a failure is reported for that source instead of crashing
    the process with an unhandled rejection.
  - **`BrokenLinksPlugin`** still checks links in the background, but checks at
    most four pages at a time. A page that fails to parse or check is logged
    instead of causing an unhandled rejection.
  - **`mosaic build`** now empties the snapshot folder completely. Previously
    sub-folders were never removed, so deleted or renamed pages lingered. A
    `--name` that resolves to the output directory itself or outside it (for
    example `.` or `../x`) is rejected, because that folder is emptied.
  - **`StickyHeader`** removes its scroll listener on unmount.
  - **Editor capabilities come only from the source.** Content could turn on the
    editor for a source that doesn't declare `writable`, either by setting
    `sourceCapabilities` or `sharedConfig.sourceCapabilities` in frontmatter,
    by pulling one in with a `$ref`, or by receiving another source's namespace
    shared config. Core and the site ignore capabilities in page frontmatter.
    The `SharedConfigPlugin` now sets `sourceCapabilities` in every
    `shared-config.json` from the source's declared capabilities after refs are
    resolved, and no longer copies them into another source.
- 168391e: Check links in `BrokenLinksPlugin` with `undici` instead of `check-links`, which removes `got`, `cacheable-request` and `http-cache-semantics` (SNYK-JS-HTTPCACHESEMANTICS-19964068) from Mosaic's dependencies. Links are checked the same way: a `HEAD` request that falls back to a retried `GET`, the same timeout and headers, and `proxyEndpoint` still only applies to `https:` links.
- 2a2f07e: Update dependencies with security fixes: `fastify` 5.12.8, `@fastify/middie` 9.3.6, `undici` 8.12.4 and `@apidevtools/json-schema-ref-parser` 16.
- 97827d1: Add section-level site search
  
  `SearchIndexPlugin` writes `search-records.json`: one record for each
  page's introduction and one for each section, with the section's heading path,
  prose (without code), and the frontmatter fields set with the new
  `records.fields` option, as plain text. By default these are `description` (falling back to
  `data.description`) and `keywords`. Section anchors use the same ids as the
  rendered headings and the table of contents, so results link to
  `route#anchor`. To leave a page out, set `search: { exclude: true }` in its
  frontmatter; to turn the file off, set `records: false`. The built-in UI migration retires the legacy search files. The record format, `SearchRecord` and
  `SearchRecordsFile`, is exported from `@jpmorganchase/mosaic-types`. The
  default config now runs the plugin at priority `-1.5`, after `$RefPlugin`, so
  titles and fields that come from `$ref`s are resolved.
  
  `@jpmorganchase/mosaic-site-middleware/search` exports `createSearchIndex`,
  which searches the records on the server or in the browser. It is built on
  MiniSearch and ranks results by Algolia-style tie-breaks: words matched, exact
  title (ignoring plurals, stop words and spaces), current namespace, typos,
  synonyms, where the words matched, exact heading, page rank, then relevance.
  Results are grouped (one per page by default) with their other matching
  sections, and include a snippet and the matched terms for `highlight`.
  
  `createSearchHandler()` is a `GET` route handler over the records, from the
  snapshot or the active-mode content server. It takes `q`, `namespace`,
  `namespaces`, `limit` and `sections` query parameters and responds with
  `{ query, results }`. The index is kept in memory: snapshot mode reloads it
  when the file changes, and active mode checks the content server every
  `maxAge` while answering from the loaded index. `loadSearchRecords()` reads the
  records without searching them.
- 97827d1: Resolve `{meta.*}` tokens anywhere in table-of-contents headings, and give those headings matching ids
  
  `TableOfContentsPlugin` only resolved a heading that was a single
  `{meta.*}` token, threw when the token didn't resolve, and ran before
  `$RefPlugin` resolved `$ref`s. It now replaces every token in a heading,
  keeps tokens that don't resolve as they are, and rebuilds the table of
  contents in `$beforeSend` for pages whose tokens need `$ref` values. The
  default config runs it at priority `-1.5`, between `$RefPlugin` and
  `LazyPagePlugin`.
  
  `serializeMdxForClient` resolves the same tokens before `rehype-slug`, so
  a heading such as `## Examples for {meta.title}` gets the id the table of
  contents links to instead of `examples-for-`. Repeated headings are now
  numbered the same way in both.
- Updated dependencies [b581d8b]
- Updated dependencies [0c4d822]
- Updated dependencies [97827d1]
- Updated dependencies [97827d1]
- Updated dependencies [97827d1]
- Updated dependencies [97827d1]
- Updated dependencies [97827d1]
- Updated dependencies [5476067]
- Updated dependencies [97827d1]
- Updated dependencies [97827d1]
- Updated dependencies [168391e]
- Updated dependencies [41e8af3]
- Updated dependencies [5d69155]
  - @jpmorganchase/mosaic-types@1.0.0-beta.99
  - @jpmorganchase/mosaic-schemas@1.0.0-beta.99

## 0.1.0-beta.98

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.98
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.98
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.98
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.98
- @jpmorganchase/mosaic-types@0.1.0-beta.98

## 0.1.0-beta.97

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.97
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.97
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.97
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.97
- @jpmorganchase/mosaic-types@0.1.0-beta.97

## 0.1.0-beta.96

### Patch Changes

- 5e42846: Improved logging by standardizing the prefix
- Updated dependencies [ce408d6]
- Updated dependencies [5e42846]
  - @jpmorganchase/mosaic-types@0.1.0-beta.96
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.96
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.96
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.96
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.96

## 0.1.0-beta.95

### Patch Changes

- 18bdd6a: Modernise the build and remove un-used site generator

  - update yarn to 4.10.3
  - pip dependencies to allow for internal JPM build
  - removed `create-site` as un-used, `site` directory can be copied, refer to docs for more details
  - remove packages `@mosaicjs/create-site` and `@jpmorganchase/mosaic-standard-generator` as they are no longer needed
  - `fsconfig.js` has moved from `@jpmorganchase/mosaic-standard-generator` to `@jpmorganchase/mosaic-cli`

  ```diff
  - import mosaicConfig from '@jpmorganchase/mosaic-standard-generator/dist/fs.config.js';
  + import mosaicConfig from '@jpmorganchase/mosaic-cli/fs.config.js';
  ```

- Updated dependencies [18bdd6a]
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.95
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.95
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.95
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.95
  - @jpmorganchase/mosaic-types@0.1.0-beta.95

## 0.1.0-beta.94

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.94
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.94
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.94
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.94
- @jpmorganchase/mosaic-types@0.1.0-beta.94

## 0.1.0-beta.93

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.93
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.93
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.93
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.93
- @jpmorganchase/mosaic-types@0.1.0-beta.93

## 0.1.0-beta.92

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.92
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.92
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.92
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.92
- @jpmorganchase/mosaic-types@0.1.0-beta.92

## 0.1.0-beta.91

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.91
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.91
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.91
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.91
- @jpmorganchase/mosaic-types@0.1.0-beta.91

## 0.1.0-beta.90

### Patch Changes

- adfb33a7: Fixed DocumentAssetsPlugin not working on Windows
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.90
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.90
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.90
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.90
  - @jpmorganchase/mosaic-types@0.1.0-beta.90

## 0.1.0-beta.89

### Patch Changes

- 3dcd0dc0: Fix bug where `ensureDir` created a directory and broke the cloning of repos
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.89
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.89
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.89
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.89
  - @jpmorganchase/mosaic-types@0.1.0-beta.89

## 0.1.0-beta.88

### Patch Changes

- 738940d9: added `remark-mdx` to `DocumentAssetsPlugin`

  when parsing JSX, it was escaping JSX elements it considered un-safe, because it thought they were html

  - @jpmorganchase/mosaic-schemas@0.1.0-beta.88
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.88
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.88
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.88
  - @jpmorganchase/mosaic-types@0.1.0-beta.88

## 0.1.0-beta.87

### Patch Changes

- Updated dependencies [14942195]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.87
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.87
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.87
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.87
  - @jpmorganchase/mosaic-types@0.1.0-beta.87

## 0.1.0-beta.86

### Patch Changes

- 89245d87: Add DocumentAssetPlugin

  The `DocumentAssetsPlugin` is responsible for copying assets from a document sub-directory to the public folder of your site. This is particularly useful for co-locating images within your document structure and referencing them from documents using relative paths.

- Updated dependencies [b8361977]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.86
  - @jpmorganchase/mosaic-types@0.1.0-beta.86
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.86
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.86
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.86

## 0.1.0-beta.85

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.85
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.85
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.85
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.85
- @jpmorganchase/mosaic-types@0.1.0-beta.85

## 0.1.0-beta.84

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.84
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.84
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.84
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.84
- @jpmorganchase/mosaic-types@0.1.0-beta.84

## 0.1.0-beta.83

### Patch Changes

- 182a4307: Fixed BreadcrumbsPlugin not working on Windows.
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.83
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.83
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.83
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.83
  - @jpmorganchase/mosaic-types@0.1.0-beta.83

## 0.1.0-beta.82

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.82
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.82
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.82
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.82
- @jpmorganchase/mosaic-types@0.1.0-beta.82

## 0.1.0-beta.81

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.81
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.81
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.81
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.81
- @jpmorganchase/mosaic-types@0.1.0-beta.81

## 0.1.0-beta.80

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.80
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.80
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.80
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.80
- @jpmorganchase/mosaic-types@0.1.0-beta.80

## 0.1.0-beta.79

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.79
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.79
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.79
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.79
- @jpmorganchase/mosaic-types@0.1.0-beta.79

## 0.1.0-beta.78

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.78
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.78
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.78
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.78
- @jpmorganchase/mosaic-types@0.1.0-beta.78

## 0.1.0-beta.77

### Patch Changes

- 3cc2ea94: handle Vertical Navigation edge cases

  - Vertical Navigation groups containing single pages should render as links rather than expandable rows
  - configured page extensions were ignored by page filter
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.77
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.77
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.77
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.77
  - @jpmorganchase/mosaic-types@0.1.0-beta.77

## 0.1.0-beta.76

### Patch Changes

- 727fcd54: feat: align to Salt Vertical Navigation pattern

  - groups now expand and collapse and do not select a route
  - sidebar group label can be defined through frontmatter `sidebar.groupLabel`
  - breadcrumbs do not display the root page
  - pagination now steps through all pages within the user journey
  - paginator buttons show the group, as well as the page title
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.76
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.76
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.76
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.76
  - @jpmorganchase/mosaic-types@0.1.0-beta.76

## 0.1.0-beta.75

### Patch Changes

- fd6d715d: - Tactical fix to remove `react-pro-sidebar` and replace with Salt's `NavigationItem`. We will remove this local `NavigationItem` once Salt merges it's own PR.
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.75
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.75
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.75
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.75
  - @jpmorganchase/mosaic-types@0.1.0-beta.75

## 0.1.0-beta.74

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.74
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.74
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.74
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.74
- @jpmorganchase/mosaic-types@0.1.0-beta.74

## 0.1.0-beta.73

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.73
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.73
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.73
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.73
- @jpmorganchase/mosaic-types@0.1.0-beta.73

## 0.1.0-beta.72

### Patch Changes

- Updated dependencies [a36a7571]
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.72
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.72
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.72
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.72
  - @jpmorganchase/mosaic-types@0.1.0-beta.72

## 0.1.0-beta.71

### Patch Changes

- c21f28e7: Fix fragments not being picked up by the table of contents plugin
- 30a19145: Fixed tags being broken when using fast-glob@^3.3.0
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.71
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.71
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.71
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.71
  - @jpmorganchase/mosaic-types@0.1.0-beta.71

## 0.1.0-beta.70

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.70
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.70
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.70
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.70
- @jpmorganchase/mosaic-types@0.1.0-beta.70

## 0.1.0-beta.69

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.69
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.69
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.69
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.69
- @jpmorganchase/mosaic-types@0.1.0-beta.69

## 0.1.0-beta.68

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.68
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.68
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.68
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.68
- @jpmorganchase/mosaic-types@0.1.0-beta.68

## 0.1.0-beta.67

### Patch Changes

- 6abf1910: Fixed table of contents indentation
- 30e2f038: Align source APIs for Figma, Storybook and Readme

  Updates to related sources so that have consistent APIs.

  - `tags` is now visible in the `meta`, previously deleted
  - use `meta.tags` rather than rely on a CSV copy in `meta.data.tags`
  - move un-neccessary `meta.data` to config (e.g `source`)
  - removed `additionalTags` and `additionalData` from Storybook source and use `meta` instead
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.67
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.67
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.67
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.67
  - @jpmorganchase/mosaic-types@0.1.0-beta.67

## 0.1.0-beta.66

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.66
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.66
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.66
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.66
- @jpmorganchase/mosaic-types@0.1.0-beta.66

## 0.1.0-beta.65

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.65
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.65
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.65
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.65
- @jpmorganchase/mosaic-types@0.1.0-beta.65

## 0.1.0-beta.64

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.64
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.64
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.64
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.64
- @jpmorganchase/mosaic-types@0.1.0-beta.64

## 0.1.0-beta.63

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.63
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.63
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.63
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.63
- @jpmorganchase/mosaic-types@0.1.0-beta.63

## 0.1.0-beta.62

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.62
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.62
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.62
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.62
- @jpmorganchase/mosaic-types@0.1.0-beta.62

## 0.1.0-beta.61

### Patch Changes

- cec89401: add `pluginTimeout` (20 secs) to fastify to prevent loading timeout
- Updated dependencies [cec89401]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.61
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.61
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.61
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.61
  - @jpmorganchase/mosaic-types@0.1.0-beta.61

## 0.1.0-beta.60

### Patch Changes

- a3da0830: New Readme Source

  This source pulls a single Readme.md from a remote Source repo.
  Typically used for third-party repos which exist already or don't want to
  create a full document hierachy and use `@jpmorganchase/mosaic-source-git-repo`.
  By pulling a single page, we can add metadata to that page via the source's config.
  It's also more performant as we do not need to pull a whole source repo.

- Updated dependencies [a3da0830]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.60
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.60
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.60
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.60
  - @jpmorganchase/mosaic-types@0.1.0-beta.60

## 0.1.0-beta.59

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.59
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.59
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.59
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.59
- @jpmorganchase/mosaic-types@0.1.0-beta.59

## 0.1.0-beta.58

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.58
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.58
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.58
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.58
- @jpmorganchase/mosaic-types@0.1.0-beta.58

## 0.1.0-beta.57

### Patch Changes

- d214d112: Add catch-all default exports for

  - `@jpmorganchase/mosaic-store`
  - `@jpmorganchase/mosaic-theme`
  - `@jpmorganchase/mosaic-workflows`

  This resolves an issue when running tests from an external repo which depends on these packages

- Updated dependencies [d214d112]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.57
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.57
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.57
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.57
  - @jpmorganchase/mosaic-types@0.1.0-beta.57

## 0.1.0-beta.56

### Patch Changes

- 7c94fb06: Ensure that pages that have subscribed to tags are properly updated when the source of the tagged content is updated.
- 6d30e29f: Add new Storybook source

  Storybook stories can be extracted from Storybook and embedded into Mosaic pages.

  The stories are extracted based on a configured filter or matching tags.

  With a page created for each Story, the author can create a dynamic index of matching stories.

  eg. An index of patterns which match a specific tag

- Updated dependencies [6d30e29f]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.56
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.56
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.56
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.56
  - @jpmorganchase/mosaic-types@0.1.0-beta.56

## 0.1.0-beta.55

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.55
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.55
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.55
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.55
- @jpmorganchase/mosaic-types@0.1.0-beta.55

## 0.1.0-beta.54

### Patch Changes

- 5c83b602: ## Feature - Advanced Sidebar Sorting

  Given a directory of pages, you can provide a sidebar sort config in the frontmatter of the directory index page which will be used to sort the other pages in the directory.

  The sort config consists of:

  - field: the path, separated by a '/', to the page metadata you want to use for sorting e.g. title or data/publicationDate
  - dataType: 'string' or 'number' or 'Date'
  - arrange: 'asc' or 'desc'

  Note that a page can still specify its sidebar priority and this will overrule any sort config specified in the index page.

  ## Example

  Let's say you have a "Newsletters" directory which has an index page and multiple newsletter pages in the same directory.

  Each newsletter page has a data property which includes the publication date of the newsletter.

  To order the newsletters in the sidebar in descending order (the newest newsletter first):

  Add the following to the **index** page frontmatter:

  ```
  sharedConfig:
    sidebar:
      sort:
        field: data/publicationDate
        dataType: date
        arrange: desc
  ```

  - @jpmorganchase/mosaic-schemas@0.1.0-beta.54
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.54
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.54
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.54
  - @jpmorganchase/mosaic-types@0.1.0-beta.54

## 0.1.0-beta.53

### Patch Changes

- d7098baa: ### Feature

  Add new `afterNamespaceSourceUpdate` plugin lifecycle method.

  This method is identical to `afterUpdate` but will **only** run if the `shouldUpdateNamespaceSources` lifecycle method returns `true`.

- Updated dependencies [d7098baa]
  - @jpmorganchase/mosaic-types@0.1.0-beta.53
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.53
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.53
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.53
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.53

## 0.1.0-beta.52

### Patch Changes

- Updated dependencies [9ad7418c]
  - @jpmorganchase/mosaic-types@0.1.0-beta.52
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.52
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.52
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.52
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.52

## 0.1.0-beta.51

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.51
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.51
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.51
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.51
- @jpmorganchase/mosaic-types@0.1.0-beta.51

## 0.1.0-beta.50

### Patch Changes

- 2f015976: ### Feat

  `enableSourcePush` is now a property of the Mosaic Config file. This functionality was previously configured using an environment variable `process.env.MOSAIC_ENABLE_SOURCE_PUSH`

  ### Fix

  The Admin API that returned the Mosaic config file now strips credentials from git reo sources

  ### Refactor

  Fastify is now used as the web server powering the `serve` functionality of the Mosaic CLI.

- Updated dependencies [2f015976]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.50
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.50
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.50
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.50
  - @jpmorganchase/mosaic-types@0.1.0-beta.50

## 0.1.0-beta.49

### Patch Changes

- 425b5a00: ### Feature

  Add new plugin lifecycle method `shouldUpdateNamespaceSources`.

  This method is called when a source emits new pages and there is another source(s) that share the same namespace.

  If `shouldUpdateNamespaceSources` returns `true` then the other source(s), i.e., not the source that triggered the initial update, will call `afterUpdate` again.

- Updated dependencies [425b5a00]
  - @jpmorganchase/mosaic-types@0.1.0-beta.49
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.49
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.49
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.49
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.49

## 0.1.0-beta.48

### Patch Changes

- 0eca1d6e: ### Fixes

  - Fix types of `IUnionVolume` so that the `promises` property is correct

  - Fix Breadcrumb generation so that the global filesystem is used to identify the full breadcrumbs path.

- Updated dependencies [0eca1d6e]
  - @jpmorganchase/mosaic-types@0.1.0-beta.48
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.48
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.48
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.48
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.48

## 0.1.0-beta.47

### Patch Changes

- Updated dependencies [6caa661a]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.47
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.47
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.47
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.47
  - @jpmorganchase/mosaic-types@0.1.0-beta.47

## 0.1.0-beta.46

### Patch Changes

- 9a2aacb5: ## Fix

  Support Mosaic `tags` on Windows

  - @jpmorganchase/mosaic-schemas@0.1.0-beta.46
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.46
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.46
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.46
  - @jpmorganchase/mosaic-types@0.1.0-beta.46

## 0.1.0-beta.45

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.45
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.45
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.45
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.45
- @jpmorganchase/mosaic-types@0.1.0-beta.45

## 0.1.0-beta.44

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.44
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.44
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.44
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.44
- @jpmorganchase/mosaic-types@0.1.0-beta.44

## 0.1.0-beta.43

### Patch Changes

- d3b8b3a: `SharedConfigPlugin` can now apply a shared config to a source that doesn't have one but shares a namespace with 1 that does.
- 7013042: Fix pages that are excluded from the sidebar having no sidebar
- 0ced179: ## Feature

  Any exception raised by plugins during any part of the plugin lifecycle are converted to instances of PluginError and tracked by the source that is running the plugins. This means plugin errors do not cause the source to close and content will continue to be served by Mosaic.

  Plugin authors should be encouraged to throw a `PluginError` as should an error occur when processing a particular page, then the full path to the page can be included in the error descriptor.

  Plugin errors are not currently surfaced to a Mosaic site but can be viewed using the list sources admin API.

  ## Fix

  The `saveContent` plugin lifecycle method is removed. This concept was replaced with workflows some time ago and should have been removed then.

- Updated dependencies [d3b8b3a]
- Updated dependencies [0ced179]
  - @jpmorganchase/mosaic-types@0.1.0-beta.43
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.43
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.43
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.43
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.43

## 0.1.0-beta.42

### Patch Changes

- 3491f29: ## Fixes

  - Update lazy import of swagger-ui in the Mosaic Open API component
  - Tab Component can use title or label props for tab title
  - SharedConfigPlugin ensures closest shared-config.json file in the
    page hierarchy is used to source the shared configuration.

- a62b028: ## Feature

  The SharedConfigPlugin will now merge shared config values.

  - @jpmorganchase/mosaic-schemas@0.1.0-beta.42
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.42
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.42
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.42
  - @jpmorganchase/mosaic-types@0.1.0-beta.42

## 0.1.0-beta.41

### Patch Changes

- Updated dependencies [898c9ad]
- Updated dependencies [5cd5a87]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.41
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.41
  - @jpmorganchase/mosaic-types@0.1.0-beta.41
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.41
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.41

## 0.1.0-beta.40

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.40
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.40
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.40
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.40
- @jpmorganchase/mosaic-types@0.1.0-beta.40

## 0.1.0-beta.39

### Patch Changes

- d2ff626: Fix `$RefPlugin` circular ref error when content updates
- 2b3948d: Fix: the `remarkMdx` plugin wasn't applied inside the Mosaic `FragmentPlugin` and `PropsTablePlugin` causing incorrect parsing of complex React components included in page content.
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.39
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.39
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.39
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.39
  - @jpmorganchase/mosaic-types@0.1.0-beta.39

## 0.1.0-beta.38

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.38
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.38
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.38
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.38
- @jpmorganchase/mosaic-types@0.1.0-beta.38

## 0.1.0-beta.37

### Minor Changes

- feb5b9e: Add path resolve in order for component path to be correct regardless of the plugin location

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.37
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.37
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.37
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.37
- @jpmorganchase/mosaic-types@0.1.0-beta.37

## 0.1.0-beta.36

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.36
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.36
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.36
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.36
- @jpmorganchase/mosaic-types@0.1.0-beta.36

## 0.1.0-beta.35

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.35
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.35
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.35
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.35
- @jpmorganchase/mosaic-types@0.1.0-beta.35

## 0.1.0-beta.34

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.34
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.34
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.34
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.34
- @jpmorganchase/mosaic-types@0.1.0-beta.34

## 0.1.0-beta.33

### Minor Changes

- e6d9594: Adds a a plugin that generates a component props table given a file path e.g. :propsTable{src="../../packages/core/src/button/Button.tsx"}

  It will allow users to embed the table within their mdx pages.

### Patch Changes

- @jpmorganchase/mosaic-schemas@0.1.0-beta.33
- @jpmorganchase/mosaic-serialisers@0.1.0-beta.33
- @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.33
- @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.33
- @jpmorganchase/mosaic-types@0.1.0-beta.33

## 0.1.0-beta.32

### Patch Changes

- Updated dependencies [a56eadb]
- Updated dependencies [8c854fd]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.32
  - @jpmorganchase/mosaic-types@0.1.0-beta.32
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.32
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.32
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.32

## 0.1.0-beta.31

### Minor Changes

- 0f702ad: Enable reading of environment variables in config files

### Patch Changes

- b609fd0: Added support for containerization of the site and cli as well as providing config for kubernetes development (skaffold)

  ## @jpmorganchase/mosaic-cli

  The cli package has been updated to support containerization.

- Updated dependencies [b609fd0]
- Updated dependencies [5a3a170]
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.31
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.31
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.31
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.31
  - @jpmorganchase/mosaic-types@0.1.0-beta.31

## 0.1.0-beta.30

### Patch Changes

- be5d1b4: Ensure `prefixDir` is an optional source property
- 18ef436: The git repo source no longer generates a double slash between the repo host and repo path.
- Updated dependencies [be5d1b4]
- Updated dependencies [18ef436]
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.30
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.30
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.30
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.30
  - @jpmorganchase/mosaic-types@0.1.0-beta.30

## 0.1.0-beta.29

### Minor Changes

- c78deb4: Flatten Sidebar
  Search Optimisation
  Public Assets Plugin
  TOC Indentation

### Patch Changes

- Updated dependencies [c78deb4]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.29
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.29
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.29
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.29
  - @jpmorganchase/mosaic-types@0.1.0-beta.29

## 0.1.0-beta.28

### Patch Changes

- 27ac914: 1. Layout improvements. 2. Fix: if a user hits a url that lands on a directory, the index file within that directory is resolved as the content. 3. Fix: improve Table of Contents component highlighting.
- Updated dependencies [27ac914]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.28
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.28
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.28
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.28
  - @jpmorganchase/mosaic-types@0.1.0-beta.28

## 0.1.0-beta.27

### Patch Changes

- b465413: Improvements to vercel deployments
- Updated dependencies [b465413]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.27
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.27
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.27
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.27
  - @jpmorganchase/mosaic-types@0.1.0-beta.27

## 0.1.0-beta.26

### Minor Changes

- 531c87a: ## Mosaic Theme

  The theme variables are now globally scoped and prefixed with `mosaic`.

  ## BrokenLinksPlugin

  The `BrokenLinksPlugin` uses a running instance of mosaic to verify that all links in the source pages are alive.

  If mosaic is running behind a corporate proxy, the `proxyEndpoint` option is required to fetch external URLs.

  Configuration:

  ```json
   {
        modulePath: '@jpmorganchase/mosaic-plugins/BrokenLinksPlugin',
        priority: -1,
        // Exclude this plugin in builds
        runTimeOnly: true,
        options: {
          baseUrl: process.env.MOSAIC_ACTIVE_MODE_URL || 'http://localhost:8080',
          proxyEndpoint: 'http://some-proxy-url'
        }
      }
  ```

  ## Next/Prev button

  The next and prev buttons are visible again on pages that have a layout that uses these buttons.

### Patch Changes

- Updated dependencies [531c87a]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.26
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.26
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.26
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.26
  - @jpmorganchase/mosaic-types@0.1.0-beta.26

## 0.1.0-beta.25

### Minor Changes

- 93e9b07: The theme contract provided by the `@jpmorganchase/mosaic-theme` package now uses locally scoped variable names via a Vanilla Extract [Theme Contract](https://vanilla-extract.style/documentation/api/create-theme-contract/). Previously the theme variables were globally scoped resulting in conflicts with other design systems.

### Patch Changes

- a36219c: - Next/Prev page buttons were not appearing at the bottom of a page sequence
  - Removed redundant snapshot page api
- Updated dependencies [a36219c]
- Updated dependencies [93e9b07]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.25
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.25
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.25
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.25
  - @jpmorganchase/mosaic-types@0.1.0-beta.25

## 0.1.0-beta.24

### Patch Changes

- 049d9af: 1. Pip Salt version 2. Issues 155, make 500 error more specific 3. button and sidebar styles 4. search opt-out
- Updated dependencies [049d9af]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.24
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.24
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.24
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.24
  - @jpmorganchase/mosaic-types@0.1.0-beta.24

## 0.1.0-beta.23

### Patch Changes

- 513d45f: Sidebar behavior and styling changes.
  Add Client-side search feature.
  Relax node engine requirements.
  Removal of patches from the site package.
  Update site generator templates.
- Updated dependencies [513d45f]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.23
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.23
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.23
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.23
  - @jpmorganchase/mosaic-types@0.1.0-beta.23

## 0.1.0-beta.22

### Patch Changes

- be89e4f: fix markdown tables and update generator's Salt patches

  - Salt patches in generator were out of sync with Mosaic repo
  - Markdown now support github flavoured markdown, such as Tables

- Updated dependencies [be89e4f]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.22
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.22
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.22
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.22
  - @jpmorganchase/mosaic-types@0.1.0-beta.22

## 0.1.0-beta.21

### Patch Changes

- f75fd5e: fix sidebar which was generated after `beforeSend` had completed
- Updated dependencies [f75fd5e]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.21
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.21
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.21
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.21
  - @jpmorganchase/mosaic-types@0.1.0-beta.21

## 0.1.0-beta.20

### Patch Changes

- 9c7b8ff: pip to beta.20
- Updated dependencies [9c7b8ff]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.20
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.20
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.20
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.20
  - @jpmorganchase/mosaic-types@0.1.0-beta.20

## 0.1.0-beta.19

### Patch Changes

- ad06d4c: ensure spinner is removed after page has loaded
- Updated dependencies [ad06d4c]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.19
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.19
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.19
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.19
  - @jpmorganchase/mosaic-types@0.1.0-beta.19

## 0.1.0-beta.18

### Patch Changes

- 066efed: Update docs with quick-start guide

  Sample docs now include a 'quick-start' guide to onboarding to AWS.

  Also

  - generator default directory is the current directory
  - after generating a site, it will run `yarn` in the created directory. This simplifies the generator call to just `yarn mosaic-create-site`

- Updated dependencies [066efed]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.18
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.18
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.18
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.18
  - @jpmorganchase/mosaic-types@0.1.0-beta.18

## 0.1.0-beta.17

### Patch Changes

- b2f6d52: Fix `pre` block code block rendering
- Updated dependencies [b2f6d52]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.17
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.17
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.17
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.17
  - @jpmorganchase/mosaic-types@0.1.0-beta.17

## 0.1.0-beta.16

### Patch Changes

- 3a5c88a: add missing `@types/node` dependency for generator
- Updated dependencies [3a5c88a]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.16
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.16
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.16
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.16
  - @jpmorganchase/mosaic-types@0.1.0-beta.16

## 0.1.0-beta.15

### Patch Changes

- aaaf255: initial release of HTTP Source package.

  An HTTP source accepts a collection of endpoints and a path to a transformer module.
  The response from fetching is transformed and merged together into 1 single collection of pages.
  Should 1 of the endpoints request fail then it will have no impact on the other requests.

- Updated dependencies [aaaf255]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.15
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.15
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.15
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.15
  - @jpmorganchase/mosaic-types@0.1.0-beta.15

## 0.1.0-beta.14

### Patch Changes

- dde3b5a: Feature release

  - Enhanced generators now have defaults.
    With one command (`yarn mosaic-create-site create`) it will generate a fully working site with both local and remote sources
  - Fix an issue where we could not clone from the master branch of git repos
  - Migrate to Next 13 image

- Updated dependencies [dde3b5a]
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.14
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.14
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.14
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.14
  - @jpmorganchase/mosaic-types@0.1.0-beta.14

## 0.1.0-beta.13

### Patch Changes

- d4da1df: incremental improvements

  - move colormode into store
  - ensure breadcrumbs and sidebar data is only added to frontmatter for pages which use a layout that has breadcrumbs or a sidebar
  - improve changeset so it can work standalone without a monorepo
  - resolev json5 vulnerability

- Updated dependencies [d4da1df]
  - @jpmorganchase/mosaic-schemas@0.1.0-beta.13
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.13
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.13
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.13
  - @jpmorganchase/mosaic-types@0.1.0-beta.13

## 0.1.0-beta.12

### Patch Changes

- 9ec358b: Upgrade React to version 18 and NextJs to version 13
- Updated dependencies [9ec358b]
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.12
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.12
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.12
  - @jpmorganchase/mosaic-types@0.1.0-beta.12

## 0.1.0-beta.11

### Patch Changes

- 146a4bb: fix SSR Initial render

  removed Salt Core patch
  added Salt Labs patch (Cascading Menu) to support SSR

- fc5d7b5: Generators can now interactively add sources

  Previously we were making local edits to our own site or examples to implement new features.
  What we wanted was the ability to create a local rig, A local rig can be used for development purposes,
  without touching our site code.

  We have added Mosaic repo commands, to enable us to generates local rigs (`yarn gen:rig`) and deploy our own
  tech docs via snapshot (`yarn gen`)

  To generate a site+snapshot from sources defined in `mosaic-generators.js`, run `yarn gen`
  To generate a dynamic site from sources defined in `mosaic-generators.js`, run `yarn gen:site`
  To generate a rig `yarn gen:rig`

  Equally these changes can be used to generate sites in other repos via the `mosaic-create-site` command.

  `yarn mosaic-create-site init` will create a `mosaic.generators.js`.

  Configure the `mosaic.generators.js` with your generator and sources, then run.

  `yarn mosaic-create-site create -i -o path/to/my-site`

  When this command is run, it will present an interactive menu of generators and output the site to `path/to/my-site`.

- Updated dependencies [146a4bb]
- Updated dependencies [fc5d7b5]
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.11
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.11
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.11
  - @jpmorganchase/mosaic-types@0.1.0-beta.11

## 0.1.0-beta.10

### Patch Changes

- af2f579: Converted repo to ESM and Salt DS nomenclature

  - Switch UITK nomenclature to Salt DS
    Upgraded to first stable version of Salt DS version 1.0.0
  - CommonJS code switched to ESM and upgraded to Node 16
  - Removed example-nextjs-ssr package as un-required, can be replaced by documentation
  - Sites can now generate immutable snapshots of content that loads content like a SGS (statically generated site)
    Snapshots can be used as a serverless solution when deployed to Vercel.
  - New Middleware package `@jpmorganchase/mosaic-site-middleware`

- Updated dependencies [af2f579]
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.10
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.10
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.10
  - @jpmorganchase/mosaic-types@0.1.0-beta.10

## 0.1.0-beta.9

### Minor Changes

- c3fee89: initial components package

  - added JSDOM testing

### Patch Changes

- Updated dependencies [c3fee89]
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.9
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.9
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.9
  - @jpmorganchase/mosaic-types@0.1.0-beta.9

## 0.1.0-beta.8

### Minor Changes

- 2dca0b1: initial release of Mosaic store package

### Patch Changes

- Updated dependencies [2dca0b1]
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.8
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.8
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.8
  - @jpmorganchase/mosaic-types@0.1.0-beta.8

## 0.1.0-beta.7

### Minor Changes

- f82c397: Initial release of theme and client side search

  We are iterating towards deploying our site code.

  This release includes

  - initial work for client-side search support
  - Mosaic theme.

### Patch Changes

- Updated dependencies [f82c397]
  - @jpmorganchase/mosaic-serialisers@0.1.0-beta.7
  - @jpmorganchase/mosaic-source-git-repo@0.1.0-beta.7
  - @jpmorganchase/mosaic-source-local-folder@0.1.0-beta.7
  - @jpmorganchase/mosaic-types@0.1.0-beta.7

## 0.1.0-beta.6

### Patch Changes

- c103b24: Release fixes for snapshot serve
- Updated dependencies [c103b24]
  - @jpmorganchase/mosaic-types@0.1.0-beta.6

## 0.1.0-beta.5

### Patch Changes

- 61a246c: This releases add support for generate / build and serve snapshots
- Updated dependencies [61a246c]
  - @jpmorganchase/mosaic-types@0.1.0-beta.5

## 0.1.0-beta.4

### Patch Changes

- bd285df: added dist to package.json
- Updated dependencies [bd285df]
  - @jpmorganchase/mosaic-types@0.1.0-beta.4

## 0.1.0-beta.3

### Patch Changes

- 457df5e: switch to public package
- Updated dependencies [457df5e]
  - @jpmorganchase/mosaic-types@0.1.0-beta.3

## 0.1.0-beta.2

### Patch Changes

- e1bbbe7: Initial release of Mosaic Core file-system.

  Mosaic is a content aggregating service which pulls content from heterogeneous data sources.

- 4b2bc51: pipped to 0.1.0-beta.1 for publishing to NPM
- Updated dependencies [e1bbbe7]
- Updated dependencies [4b2bc51]
  - @jpmorganchase/mosaic-types@0.1.0-beta.2

## 0.1.0

### Patch Changes

- e1bbbe7: Initial release of Mosaic Core file-system.

  Mosaic is a content aggregating service which pulls content from heterogeneous data sources.

- Updated dependencies [e1bbbe7]
- Updated dependencies [bbc853c]
  - @jpmorganchase/mosaic-types@0.1.0

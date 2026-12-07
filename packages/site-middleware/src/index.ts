// Server-side serialise → client-side render MDX pipeline used by
// `<BodyServer />` in the App Router catch-all and by the editor's
// `compilePreview` Server Action.
export * from './serializeMdxForClient.js';
// Type re-export so hosts can pass `highlight: { langs: [...] }` with
// full type-checking without reaching into the `plugins/` subpath.
export type { HighlightCodeBlocksOptions } from './plugins/highlightCodeBlocks.js';
// SEO sitemap loader. Prerendering uses the independent route inventory.
export * from './loadSitemap.js';
export * from './routes.js';
// Discovery metadata for App Router hosts, independent of the Markdown corpus.
export { getLlmsDiscovery, createLlmsDiscoveryLoader } from './llmsDiscovery.js';
export type { LlmsDiscovery } from './llmsDiscovery.js';
// Cached, parallelisable per-request loaders consumed by App Router
// route segments (`getMdxRaw`, `getSharedConfig`).
export * from './cachedLoaders.js';
// Canonical document/config context, including aliases and folder indexes.
export * from './resolveContent.js';
// Standalone cache-tag constants — importable without dragging in
// `cachedLoaders.ts`' fs/front matter dependencies. The
// `/api/revalidate` route imports from here directly so Next.js' NFT
// trace stays small.
export * from './cacheTags.js';
// `GET` route handler for site search, over `search-records.json`. The
// search engine itself is the isomorphic `/search` subpath.
export * from './searchHandler.js';
// `GET` route handler serving the docs as Markdown for agents: each page,
// `llms.txt` and `llms-full.txt`, written by `LlmsTxtPlugin`.
export * from './llmsHandler.js';
export * from './newPageHandler.js';

export { getFrameConfigBaseline } from './frameConfigBaseline.js';

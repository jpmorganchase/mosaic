import {
  buildMosaicMetadata,
  canonicalRouteHref
} from '@jpmorganchase/mosaic-site-middleware/metadata';
/**
 * App Router document route.
 *
 * Data loading: `resolveContent` loads the shared config
 * (header/footer/nav) and raw MDX text in parallel using the cached
 * primitives exported by `mosaic-site-middleware`. Identical reads
 * collapse to a single backing fetch. The root SearchProvider loads
 * search data separately, when needed.
 * Invalidation is by `revalidateTag('mosaic-content')` from
 * `app/api/revalidate/route.ts`.
 *
 * MDX rendering: `<BodyServer />` serialises the raw MDX text with
 * `serializeMdxForClient` and hands the result to the client
 * `<MdxRenderer />`. When the URL carries `?edit=1` we render
 * `<EditorBody />` instead — the Lexical editor lazily code-split
 * behind a Suspense boundary so VIEW mode never pays its cost.
 *
 * Edit-mode auth gate: `?edit=1` requires a signed-in session. The
 * check happens here in the server component so the editor bundle is
 * never even shipped to an un-authenticated client.
 *
 * Static-export path: when `MOSAIC_MODE` starts with `snapshot`,
 * this route is `force-static` and `generateStaticParams` enumerates
 * every selected document URL from `mosaic-routes.json`. The edit branch is
 * unreachable in a static export (no `auth()` available, no Server
 * Actions) so we ignore `?edit=1` and always render the body.
 *
 * Metadata: `generateMetadata` reuses `resolveContent` (in
 * `./resolveContent.ts`) for frontmatter, and because it is
 * `cache()`-wrapped the underlying file/HTTP read happens once per
 * request even though `generateMetadata` and the page render both
 * consume it.
 */
import { cache } from 'react';
import path from 'node:path';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { connection } from 'next/server';
import type { MosaicMode } from '@jpmorganchase/mosaic-types';
import {
  encodeConfig,
  type ConfigPacket,
  type ConfigRecord
} from '@jpmorganchase/mosaic-store/config-transport';
import {
  getMdxRawSource,
  getNewPageSharedConfig,
  resolveMosaicMode,
  serializeMdxForClient
} from '@jpmorganchase/mosaic-site-middleware';

import { auth, AUTH_ENABLED, isAuthorizedEditor } from '../../../auth';
import { withCapabilityBypass } from '../../../lib/capabilities';
import { loadFrameConfigBaseline } from '../../../lib/frameConfig';
import { AUTHORING_URL, authoringHref } from '../../../lib/authoring';
import { StoreShell } from '../../providers';
import { FrameSync } from '../NamespaceFrame';
import { PageConfigBoundary } from '../PageConfigBoundary';
import {
  DYNAMIC_PROBE_NAMESPACE,
  loadStaticRouteParams,
  shouldPrerenderSnapshot
} from '../staticRouteParams';
import { BodyServer } from './BodyServer';
import { CanonicalizeUrl } from './CanonicalizeUrl';
// The Lexical editor is lazy-loaded from a Client Component wrapper so
// view-mode visitors never download it (see `EditorBodyLazy.tsx`).
import { EditorBodyLazy as EditorBody } from './EditorBodyLazy';
import { RouteMetadata } from './RouteMetadata';
import { LlmsMetadata } from './LlmsMetadata';
import { buildNewPageTemplate, composeTemplate } from './newPageTemplate';
import { canonicalRoute, isFolderIndexRedirect, resolveContent } from './resolveContent';

interface PageProps {
  params: Promise<{ namespace: string; route?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Route segment config. We deliberately don't export `dynamic` here:
// the App Router infers the right mode from `generateStaticParams`.
//
//   - Snapshot **production** build → `generateStaticParams` returns
//     selected URLs from `mosaic-routes.json`; Next pre-renders them at build
//     time. With `dynamicParams = true` (the default) requests for any
//     unknown path fall through to on-demand SSR (which fails with 404
//     via `notFound()` from the page below — same behaviour as a
//     static export's missing file).
//   - Snapshot **dev** build → treated like active mode (see below) so
//     hand-edits to MDX files under `snapshots/` show up on the next
//     navigation without a dev-server restart. Pre-rendering in `next
//     dev` would defeat hot-reload because the route's RSC payload
//     would be cached after first render and the underlying
//     `fs.readFile` for the MDX would never run again.
//   - Active build → a synthetic path (see `DYNAMIC_PROBE_NAMESPACE`)
//     makes Next classify this route as request-time rendered.
//
// Setting `dynamic = 'force-dynamic'` would defeat the snapshot
// pre-render and was only needed earlier as a workaround for a
// conditional that App Router refuses to statically analyse.
//
// Namespace roots (`/mosaic`) and root-level documents (`/about`) have no
// route segments, so `../page.tsx` renders them; see `../staticRouteParams.ts`.
export async function generateStaticParams(): Promise<{ namespace: string; route: string[] }[]> {
  if (!shouldPrerenderSnapshot) {
    // `connection()` below stops this page's prerender before resolving its
    // synthetic pathname. No page is emitted for this build-only probe.
    return [{ namespace: DYNAMIC_PROBE_NAMESPACE, route: ['index'] }];
  }
  return (await loadStaticRouteParams()).filter(({ route }) => route.length > 0);
}

/**
 * Resolve the per-request inputs (pathname + Mosaic mode/contentUrl).
 * `cache()`'d so `generateMetadata` and the page render share one
 * resolution; identity on the returned shape is preserved across
 * calls so downstream `cache()`'d loaders also dedupe.
 *
 * The mode and contentUrl come from env, not request headers.
 */
const resolveRouteInputs = cache(
  async (
    params: PageProps['params']
  ): Promise<{ pathname: string; mode: MosaicMode; contentUrl: string }> => {
    const [{ namespace, route = [] }] = await Promise.all([
      params,
      // Opt into request-time rendering whenever we are NOT
      // pre-rendering. In a production snapshot build we want the route
      // fully static (skipping `connection()` is what keeps it that
      // way); in a snapshot dev build we want the opposite, so MDX file
      // edits are picked up on the next request. In active mode it's
      // mandatory regardless.
      shouldPrerenderSnapshot ? Promise.resolve() : connection()
    ]);
    const pathname = '/' + [namespace, ...route].map(encodeURIComponent).join('/');
    const { mode, contentUrl } = resolveMosaicMode();
    return { pathname, mode, contentUrl };
  }
);

/**
 * Server-side metadata. Reuses `resolveContent` (whose result
 * carries pre-parsed frontmatter) so the underlying file/HTTP read
 * and YAML parse happen once per request, shared with the page
 * render below.
 *
 * The canonical URL comes from the page's `route` frontmatter, so a
 * folder URL (`/a/b` serving `/a/b/index`) and an alias both point
 * search engines at the page's own route, in every content mode.
 *
 * Returns an empty `Metadata` for non-success cases (the page render
 * handles redirect / not-found / error signalling and would override
 * whatever metadata we returned anyway).
 */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { pathname, mode, contentUrl } = await resolveRouteInputs(params);
  const resolved = await resolveContent(pathname, mode, contentUrl);

  if (resolved.kind !== 'mdx') return {};

  const { frontmatter } = resolved.mdx;
  const title = typeof frontmatter.title === 'string' ? frontmatter.title : undefined;
  const description =
    typeof frontmatter.description === 'string' ? frontmatter.description : undefined;
  const ogImage = typeof frontmatter.image === 'string' ? frontmatter.image : undefined;
  const metadata = buildMosaicMetadata(resolved);

  return {
    ...metadata,
    openGraph: {
      type: 'article',
      ...(title && { title }),
      ...(description && { description }),
      ...(ogImage && { images: [{ url: ogImage }] })
    },
    twitter: {
      card: ogImage ? 'summary_large_image' : 'summary',
      ...(title && { title }),
      ...(description && { description }),
      ...(ogImage && { images: [ogImage] })
    }
  };
}

export default async function RoutePage({ params, searchParams }: PageProps) {
  const { pathname, mode, contentUrl } = await resolveRouteInputs(params);

  // `resolveContent` issues `getMdxRaw` + `getSharedConfig` and
  // transparently follows any folder→index redirect the upstream
  // returns for `pathname`. The same call ran from
  // `generateMetadata` is request-cached so we pay nothing extra
  // here.
  //
  // `searchParams` is awaited alongside them so the `?edit=1`
  // check costs no extra latency — but only when we're *not*
  // prerendering. Awaiting `searchParams` during a static-export
  // prerender promotes the route to dynamic and breaks the build;
  // the EDIT branch is unreachable in static export anyway
  // (`auth()` is stubbed).
  const [resolved, sp] = await Promise.all([
    resolveContent(pathname, mode, contentUrl),
    shouldPrerenderSnapshot
      ? (Promise.resolve({}) as Promise<Record<string, string | string[] | undefined>>)
      : searchParams
  ]);

  // Real (non-folder-index) redirect from upstream — surface to
  // the client so the URL bar updates. Folder→index redirects were
  // already absorbed inside `resolveContent`.
  if (resolved.kind === 'redirect') redirect(resolved.destination);

  // This environment's pages are edited on another site
  // (`MOSAIC_AUTHORING_URL`): send edit and create requests there, so
  // nobody edits here against this environment's branch.
  if (AUTHORING_URL && (sp.edit === '1' || sp.new === '1')) {
    redirect(authoringHref(pathname, sp));
  }

  // For a normal view/edit request a missing page is a 404. For
  // a `?new=1` request a missing page is EXPECTED (the file
  // doesn't exist yet — we're about to create it) so we hand
  // off to the create-mode branch below instead of 404'ing.
  // The auth gate inside that branch is the actual security
  // boundary; unauthenticated `?new=1` requests fall through
  // to the same 404 the view branch would have produced.
  const newRequested = sp.new === '1';
  const newPossible = newRequested && !shouldPrerenderSnapshot;
  // Only a signed-in editor can create a page, so check the session
  // before looking up the missing page's folder: that can take a
  // content-server request per folder level. The session is reused below.
  const createSessionPromise =
    AUTH_ENABLED && newPossible && resolved.kind === 'not-found' && !resolved.redirectLimitReached
      ? auth()
      : undefined;
  const createUser = (await createSessionPromise)?.user;

  // Apply the dev capability-bypass to the shared config before
  // anyone (server gate, store, client hook) reads it. The override
  // is the closed default — `{ writable: true }` — applied via a
  // shallow merge so authored fields (header, footer, etc.) are
  // preserved. Only an editor's create request needs the source's
  // creation metadata.
  const sharedConfig =
    createUser && isAuthorizedEditor(createUser)
      ? await getNewPageSharedConfig(path.posix.dirname(resolved.pathname), mode, contentUrl, {
          transformSharedConfig: withCapabilityBypass
        })
      : withCapabilityBypass(resolved.sharedConfig);

  // Source-capability gate. Absent capabilities (no shared-config
  // for the subtree, or a source that hasn't opted in) means
  // `writable` is `false` — the closed default. Applies equally
  // to the edit and create branches; a hand-typed `?edit=1` or
  // `?new=1` against a non-writable page falls through to view
  // mode rather than mounting the editor for a save that would
  // fail at the workflows layer.
  const isWritableSource = sharedConfig?.sourceCapabilities?.writable === true;
  if (resolved.kind === 'not-found' && !(newPossible && isWritableSource)) notFound();

  // The backing file is authoritative for raw-source reads and saves.
  // An alias or authored public permalink can live in another folder;
  // neither should become the editor's save target or select its source.
  const resolvedPathname = resolved.kind === 'mdx' ? resolved.sourcePathname : pathname;
  // The route search engines index for this page (see `canonicalRoute`).
  // Undefined for the create flow: the page doesn't exist yet.
  const canonicalPathname =
    resolved.kind === 'mdx'
      ? canonicalRoute(resolved.mdx.frontmatter, resolved.pathname)
      : undefined;
  const canonicalHref =
    resolved.kind === 'mdx'
      ? canonicalRouteHref(resolved.mdx.frontmatter, resolved.pathname)
      : undefined;

  // `resolved.kind === 'mdx' | 'not-found'` from here on. For the
  // `not-found + newPossible` case `raw` doesn't exist; we
  // synthesise the body below from a blank-page template.
  const onDiskFrontmatter =
    resolved.kind === 'mdx' ? resolved.mdx.frontmatter : ({} as Record<string, unknown>);
  const onDiskRaw = resolved.kind === 'mdx' ? resolved.mdx.raw : '';
  // `resolveContent` has already put the page's authored `sharedConfig`
  // (a per-page header or footer) over its folder's, keeping
  // `sourceCapabilities` from the folder so content can't turn on the
  // editor. Set it last so the frontmatter's copy can't override it.
  const storeProps = {
    ...onDiskFrontmatter,
    route: canonicalPathname ?? resolvedPathname,
    sharedConfig
  };

  // If `?new=1` was requested AND the route already exists on
  // disk, the create flow is unsafe (we'd silently clobber the
  // existing page on save). Redirect to the existing route in
  // edit mode with an `existed=1` query the dialog can surface
  // as a hint. We do this here rather than in the dialog so the
  // editor never even mounts for a route the author misidentified.
  //
  // Skip the redirect when the source isn't writable — there's
  // no edit branch to redirect to, so just fall through and
  // render view mode.
  //
  // Send readers to the public canonical edit URL. The editor still
  // receives the backing file as its raw-source/save target below.
  if (newRequested && resolved.kind === 'mdx' && isWritableSource) {
    redirect(`${canonicalHref ?? pathname}?edit=1&existed=1`);
  }

  // Edit-mode gate: only honour `?edit=1` for signed-in users on a
  // dynamic (non-static-export) deployment, **and** only when the
  // page's owning source has declared itself writable. The auth
  // check happens here on the server so an un-authenticated request
  // never receives the editor bundle at all — defense in depth,
  // regardless of any client-side UI gating in `AppHeaderControls`.
  //
  // The source-capability check is the second defense layer: even
  // a signed-in user can't bypass `AppHeaderControls`'s hidden
  // button by hand-typing `?edit=1` on a page whose source has no
  // backing persistence workflow (a save would fail at the
  // workflows layer anyway — we just refuse to mount the editor
  // for it).
  //
  // When the edit branch is at all possible (`editRequested &&
  // !shouldPrerenderSnapshot`) we speculatively kick off
  // `getMdxRawSource` in parallel with `auth()`. The raw-source
  // fetch is the editor's Frontmatter-tab data source — same shape
  // as `getMdxRaw` but hits the CLI's `/_mosaic-raw/*` endpoint,
  // bypassing the plugin pipeline. Speculating it here costs at
  // most one extra HTTP request when auth ends up failing (still
  // cheap, the route is server-local in active mode); when auth
  // succeeds we've already paid the latency in parallel with the
  // auth check rather than serially after it.
  //
  // Keyed on `resolvedPathname` so a request to `/foo` (which
  // resolved to `/foo/index`) fetches the raw bytes for the
  // canonical file the editor will be saving back to.
  const editRequested = sp.edit === '1';
  const editPossible = editRequested && !shouldPrerenderSnapshot;
  // Auth is required for both the edit and the create branch.
  // Compute once + share the resulting session promise so we
  // never pay for two `auth()` calls in a single request (a create
  // request has already started it, above).
  //
  // `AUTH_ENABLED` is the deployment-wide switch (see `src/auth.ts`).
  // When false, the editor is unreachable end-to-end: `auth()` is the
  // no-op stub that returns `null` anyway, but short-circuiting here
  // avoids importing the session-resolution path at all on no-auth
  // deployments (helping bundlers tree-shake more aggressively).
  const authPossible = AUTH_ENABLED && (editPossible || newPossible) && isWritableSource;
  const sessionPromise = authPossible ? createSessionPromise ?? auth() : Promise.resolve(null);
  // Raw-source fetch is only meaningful for the edit branch.
  // For the create branch we synthesise a raw envelope below
  // (`effectiveRawSource`) around the same template bytes the
  // body editor is seeded with, so the Frontmatter tab gets the
  // editable form rather than the read-only viewer — there's
  // no on-disk file to fetch for a page that doesn't exist yet.
  // Gated on `isWritableSource` too — no point fetching raw
  // bytes for a page the editor will refuse to mount.
  const rawSourcePromise =
    editPossible && isWritableSource && resolved.kind === 'mdx'
      ? getMdxRawSource(
          resolvedPathname.split('/').map(encodeURIComponent).join('/'),
          mode,
          contentUrl
        )
      : Promise.resolve(undefined);
  const [session, rawSource] = await Promise.all([sessionPromise, rawSourcePromise]);
  const isEditor = session?.user != null && isAuthorizedEditor(session.user);
  const editing = editRequested && isWritableSource && resolved.kind === 'mdx' && isEditor;
  const creating = newPossible && isWritableSource && isEditor;
  // A missing page only renders for someone who can create it. Everyone
  // else gets the 404 a plain view would, not an empty 200 page.
  if (resolved.kind === 'not-found' && !creating) notFound();
  const editorUser =
    (editing || creating) && session?.user
      ? {
          sid:
            (session.user as { sid?: string }).sid ?? session.user.email ?? session.user.name ?? '',
          displayName: session.user.name ?? '',
          email: session.user.email ?? ''
        }
      : undefined;

  // Blank-page template for the create branch. The title comes
  // from `?title=...` (URL-encoded by the New-Page dialog);
  // fall back to "New Page" if absent so the editor still has
  // a sensible title to render.
  //
  // Sanitisation: strip `---` (would break out of the
  // frontmatter block) before injection. Trim to bound the
  // string the user can dump into the template. The actual YAML
  // quoting / escaping is handled by `stringifyFrontmatter`
  // inside `composeTemplate`, so we don't have to think about
  // embedded newlines, quotes, or backticks here.
  //
  // The body skeleton itself is delegated to
  // `./newPageTemplate.ts` so each app integrator can customise
  // it (different starter content per folder, extra required
  // frontmatter keys for their layout set, etc.) without
  // editing this route. See the doc comments at the top of that
  // file for the contract.
  const sanitiseTitle = (t: string) => t.replace(/---+/g, '').trim().slice(0, 200) || 'New Page';
  const newPageTitle = creating
    ? sanitiseTitle(typeof sp.title === 'string' ? sp.title : 'New Page')
    : '';
  const newPageRaw = creating
    ? composeTemplate(
        buildNewPageTemplate({
          title: newPageTitle,
          pathname,
          parentFolder: pathname.replace(/\/[^/]*$/, '')
        })
      )
    : '';
  // Pick the body bytes the editor will be seeded with. Create
  // branch: the synthesised template. Edit / view branch: the
  // on-disk raw bytes.
  const raw = creating ? newPageRaw : onDiskRaw;

  // Frontmatter editor wiring for the create branch.
  //
  // `FrontmatterPanel` mounts the editable `FrontmatterEditor`
  // ONLY when it receives a `rawSource` of `{ kind: 'raw', ... }`
  // — every other shape (including the `undefined` we'd otherwise
  // pass for new pages) falls through to the read-only viewer.
  // For new pages the synthesised template IS the authored
  // source (there's nothing on disk yet to fetch), so we
  // synthesise a matching `raw` envelope around the same bytes
  // and pass that in. The result is that the Frontmatter tab is
  // immediately editable on a new page, seeded with whatever the
  // template put in the YAML block (currently `title: ...`),
  // and the save dialog's existing `frontmatter` payload path
  // picks up any edits unmodified.
  //
  // `namespace` is `undefined` because the page doesn't yet
  // belong to a Mosaic namespace — that gets resolved when the
  // file is committed and the source picks it up. The editor's
  // `pillLabel` falls back to "On-disk source" rather than
  // "On-disk source · <ns>" in that case, which is the right
  // copy for a not-yet-written file.
  const effectiveRawSource = creating
    ? ({ kind: 'raw', bytes: newPageRaw, namespace: undefined } as const)
    : rawSource;

  // View mode compiles the MDX here (rather than inside `<BodyServer>`)
  // so the store can share the compiled frontmatter's navigation data
  // with `<MdxRenderer>`: when both client props reference the same
  // objects, the RSC payload serialises them once instead of twice.
  // Only swapped in when the two YAML parsers agree on the value.
  const compiledSource = editing || creating ? undefined : await serializeMdxForClient(raw);
  const compiledFrontmatter =
    compiledSource && 'frontmatter' in compiledSource
      ? (compiledSource.frontmatter as Record<string, unknown>)
      : undefined;
  if (compiledFrontmatter) {
    for (const key of ['sidebarData', 'navigation', 'tableOfContents', 'breadcrumbs']) {
      const shared = compiledFrontmatter[key];
      if (
        shared !== undefined &&
        JSON.stringify(shared) === JSON.stringify((storeProps as Record<string, unknown>)[key])
      ) {
        (storeProps as Record<string, unknown>)[key] = shared;
      }
    }
  }

  // Content identity belongs to the layout's actual baseline, not to the
  // backing source inferred from a URL segment. The resolved page config
  // remains authoritative, including its current source capabilities.
  const configBaseline =
    !editing && !creating && sharedConfig
      ? await loadFrameConfigBaseline(`/${pathname.split('/')[1]}/index`, mode, contentUrl)
      : undefined;
  const packets: Record<string, ConfigPacket> | undefined =
    configBaseline && sharedConfig
      ? {
          resolved: encodeConfig(sharedConfig as ConfigRecord, configBaseline, {
            alwaysSendKeys: ['sourceCapabilities']
          })
        }
      : undefined;
  let renderedSource = compiledSource;
  let authoredConfigKey: string | undefined;
  // Compiled MDX carries authored values, which may differ from the final
  // store config. Adapt only the standard aliased meta contract and clone
  // the cached result; explicit custom scopes retain their original payload.
  const authoredConfig = compiledFrontmatter?.sharedConfig;
  if (
    packets &&
    compiledSource &&
    compiledFrontmatter &&
    typeof authoredConfig === 'object' &&
    authoredConfig !== null &&
    !Array.isArray(authoredConfig) &&
    (Object.getPrototypeOf(authoredConfig) === Object.prototype ||
      Object.getPrototypeOf(authoredConfig) === null) &&
    compiledSource.scope?.meta === compiledFrontmatter
  ) {
    packets.authored = encodeConfig(authoredConfig as ConfigRecord, configBaseline);
    const frontmatter = { ...compiledFrontmatter };
    delete frontmatter.sharedConfig;
    renderedSource = {
      ...compiledSource,
      frontmatter,
      scope: { ...compiledSource.scope, meta: frontmatter }
    };
    authoredConfigKey = 'authored';
  }
  const transportedStoreProps = { ...storeProps };
  if (packets) delete transportedStoreProps.sharedConfig;

  // Intentionally no nested `<Suspense>` and no sibling `loading.tsx`
  // at the route segment for the VIEW branch. When a `<Link>`-driven
  // navigation enters a React transition (the default) *and* there is
  // no Suspense fallback above the suspending server component, React
  // keeps the previous committed UI mounted until the new RSC payload
  // is ready, then swaps — no flash. A segment-level `loading.tsx`
  // would force the fallback to show *during* the transition,
  // re-creating the flash.
  //
  // The EDIT/CREATE branch resolves `EditorBody` via `next/dynamic`
  // (in the `EditorBodyLazy` client wrapper). The chunk loads
  // asynchronously on the first edit/create render; React's built-in
  // Suspense handling for dynamic components keeps the previous UI on
  // screen until the chunk arrives, then swaps in `<EditorBody>` —
  // same no-flash behaviour as VIEW.
  const page = (
    <StoreShell
      storeProps={transportedStoreProps}
      sharedConfigKey={packets ? 'resolved' : undefined}
      isEditing={editing || creating}
    >
      {/*
        URL canonicaliser. Mounted when the browser URL is the folder
        shorthand of the page's canonical route (e.g.
        `/mosaic/getting-started` serving
        `/mosaic/getting-started/index`), whether the content server
        redirected (active mode) or served the folder's index directly
        (snapshot modes). It rewrites the URL bar with
        `window.history.replaceState` after commit — no second
        request, no remount. See `CanonicalizeUrl.tsx`. Aliases keep
        their URL; `generateMetadata` points them at the canonical.
      */}
      {canonicalHref && isFolderIndexRedirect(pathname, canonicalHref) && (
        <CanonicalizeUrl canonical={canonicalHref} />
      )}
      {/* The header and body resolve relative URLs from the same canonical
          content route, even when this request uses a short URL or alias. */}
      <FrameSync
        route={storeProps.route}
        sharedConfig={packets ? undefined : sharedConfig}
        sharedConfigKey={packets ? 'resolved' : undefined}
        isEditing={editing || creating}
      />
      <RouteMetadata />
      {canonicalPathname && <LlmsMetadata route={canonicalPathname} />}
      {editing || creating ? (
        <EditorBody
          raw={raw}
          rawSource={effectiveRawSource}
          user={editorUser}
          isNewPage={creating}
          route={resolvedPathname}
        />
      ) : (
        <BodyServer
          type="mdx"
          raw={raw}
          source={renderedSource}
          sharedConfigKey={authoredConfigKey}
        />
      )}
    </StoreShell>
  );
  return packets ? (
    <PageConfigBoundary packets={packets} pathname={pathname}>
      {page}
    </PageConfigBoundary>
  ) : (
    page
  );
}

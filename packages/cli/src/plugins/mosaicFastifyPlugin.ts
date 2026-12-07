import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import fp from 'fastify-plugin';
import MosaicCore from '@jpmorganchase/mosaic-core';
import { MosaicConfig, IUnionVolume } from '@jpmorganchase/mosaic-types';
import path from 'node:path';
import fs from 'node:fs';

import { buildLiveRouteInventory } from '../routeInventory.js';
import { normaliseRawSourceUrl, resolveRawSourcePath } from './resolveRawSourcePath.js';

export interface FastifyMosaicPluginOptions {
  config: MosaicConfig;
  scope?: string[];
  mosaic: MosaicCore;
}

export interface FastifyMosaic {
  config: MosaicConfig;
  core: MosaicCore;
  fs: IUnionVolume;
  scope?: string[];
}

/**
 * URL prefix for the raw-source route. The leading underscore
 * and double-segment shape keep it from ever colliding with a
 * real content URL (Mosaic content lives under namespace
 * prefixes that source plugins control; no source can register
 * a prefix starting with `_mosaic-`).
 */
const RAW_ROUTE_PREFIX = '/_mosaic-raw';

/** Decode URL segments once, keeping URL delimiters out of the filesystem path. */
function contentPathname(url: string): string | undefined {
  try {
    const segments = url.split(/[?#]/, 1)[0].split('/').map(decodeURIComponent);
    if (
      segments.some(
        // eslint-disable-next-line no-control-regex
        segment => segment === '.' || segment === '..' || /[/\\\x00-\x1f\x7f]/.test(segment)
      )
    ) {
      return undefined;
    }
    return segments.join('/');
  } catch {
    return undefined;
  }
}

async function fastifyMosaic(fastify: FastifyInstance, options: FastifyMosaicPluginOptions) {
  const { config, scope, mosaic } = options;
  const fs$ = Array.isArray(scope) ? mosaic.filesystem.scope(scope) : mosaic.filesystem;
  fastify.decorate('mosaic', { config, core: mosaic, fs: fs$, scope });

  // A live inventory has no snapshot completion identity. Never cache it across
  // source updates or mount changes, and never run page read/compile hooks here.
  fastify.get('/mosaic-routes.json', async (_req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const routes = await buildLiveRouteInventory({
      filesystem: fs$,
      pageExtensions: config.pageExtensions ?? ['.mdx'],
      ignorePages: config.ignorePages
    });
    return { version: 1, routes };
  });

  fastify.get('/mosaic-new-page-sources.json', async (_req, reply) => {
    reply.header('Cache-Control', 'no-store');
    return { version: 1, sources: mosaic.getNewPageSources(scope) };
  });

  /**
   * Raw on-disk source fetch.
   *
   * Returns the bytes of a page **as they exist on the source
   * filesystem**, before any Mosaic plugin has touched them. The
   * in-browser editor calls this to populate its Frontmatter
   * tab with the author-authored frontmatter rather than the
   * post-plugin enriched view that the general `/*` route
   * serves.
   *
   * Status codes:
   *   - 200: raw bytes returned; `Content-Type` set from
   *     extension to match the general route's convention so
   *     fetchers can reuse the same parsing logic.
   *   - 404 with `X-Mosaic-Raw-Status: no-matching-source`:
   *     no configured source claims this URL. The editor can
   *     surface "page is virtual / synthesised".
   *   - 404 with `X-Mosaic-Raw-Status: unsupported-source`
   *     and `X-Mosaic-Raw-Module: <modulePath>`:
   *     the URL is owned by a source kind this route doesn't
   *     yet read raw bytes from (git-repo, http, figma, …).
   *     Lets the editor render a precise "frontmatter editing
   *     requires a local-folder source" hint rather than a
   *     generic failure.
   *   - 404 plain: file is owned by a supported source but
   *     doesn't exist on disk (mid-rename, deleted, race with
   *     `fs.watch`). Editor should retry on next mount.
   *   - 500: read failed for an unexpected reason; logged on
   *     the server.
   *
   * Registered *before* the catch-all `/*` so Fastify's
   * route-matching prefers it for matching URLs.
   */
  fastify.get(`${RAW_ROUTE_PREFIX}/*`, async (req: FastifyRequest, reply: FastifyReply) => {
    // Use the same decoded document path for ownership and disk resolution;
    // query parameters are not part of an authored filename.
    const pageUrl = normaliseRawSourceUrl(req.url.slice(RAW_ROUTE_PREFIX.length) || '/');
    if (pageUrl === undefined) {
      reply.header('X-Mosaic-Raw-Status', 'no-matching-source');
      reply.status(404).send();
      return;
    }

    const owner = await mosaic.getSourceDefinitionForPath(pageUrl, scope);
    // Published content uses its actual owner. Unpublished authored files (e.g.
    // JSON under an MDX source) fall back to registered sources, so stopped or
    // replaced sources cannot keep serving stale authored files from config.
    const scopedSources = owner
      ? [owner]
      : (await mosaic.listSources()).flatMap(({ name }) => {
          const source = mosaic.getSourceDefinition(name);
          return source && (!Array.isArray(scope) || scope.includes(source.namespace))
            ? [source]
            : [];
        });
    const resolution = resolveRawSourcePath(req.url.slice(RAW_ROUTE_PREFIX.length), scopedSources);

    if (resolution.kind === 'no-matching-source') {
      reply.header('X-Mosaic-Raw-Status', 'no-matching-source');
      reply.status(404).send();
      return;
    }

    if (resolution.kind === 'unsupported-source') {
      reply.header('X-Mosaic-Raw-Status', 'unsupported-source');
      reply.header('X-Mosaic-Raw-Module', resolution.modulePath);
      reply.status(404).send();
      return;
    }

    try {
      // The resolver's check is lexical; a symlink inside the source
      // folder could still point anywhere on disk. Compare real paths.
      const [realRoot, realFile] = await Promise.all([
        fs.promises.realpath(resolution.rootDir),
        fs.promises.realpath(resolution.filePath)
      ]);
      const relativeToRoot = path.relative(realRoot, realFile);
      if (
        relativeToRoot === '..' ||
        relativeToRoot.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relativeToRoot)
      ) {
        reply.header('X-Mosaic-Raw-Status', 'no-matching-source');
        reply.status(404).send();
        return;
      }
      const stat = await fs.promises.stat(realFile);
      if (!stat.isFile()) {
        reply.header('X-Mosaic-Raw-Status', 'not-a-file');
        reply.status(404).send();
        return;
      }
      // Match the general route's Content-Type vocabulary so
      // clients can switch transparently between the two
      // endpoints.
      const ext = path.extname(resolution.filePath);
      if (ext === '.mdx') reply.header('Content-Type', 'text/mdx');
      else if (ext === '.json') reply.header('Content-Type', 'application/json');
      else if (ext === '.xml') reply.header('Content-Type', 'application/xml');
      // Echo the resolved namespace so a future debug panel
      // can show "this raw file came from source X".
      reply.header('X-Mosaic-Raw-Namespace', resolution.namespace);
      const bytes = await fs.promises.readFile(realFile);
      reply.send(bytes);
    } catch (e: unknown) {
      // ENOENT is expected during writes/renames; surface as
      // 404 rather than 500 so the client can retry without a
      // noisy stack trace.
      if ((e as NodeJS.ErrnoException)?.code === 'ENOENT') {
        reply.status(404).send();
        return;
      }
      console.error('[Mosaic][raw]', e);
      reply.status(500).send();
    }
  });

  /**
   * General content fetch
   */
  fastify.get('/*', async (req: FastifyRequest, reply: FastifyReply) => {
    const pathname = contentPathname(req.url);
    if (!pathname) {
      reply.status(404).send();
      return;
    }
    try {
      if (await fs$.promises.exists(pathname)) {
        if ((await fs$.promises.stat(pathname)).isDirectory()) {
          const indexPath = path.posix.join(pathname, 'index');
          if (await fs$.promises.exists(indexPath)) {
            // Don't do an actual redirect - just send the URL as the response
            reply.header('Content-Type', 'application/json');
            reply
              .status(302)
              .send({ redirect: indexPath.split('/').map(encodeURIComponent).join('/') });
          } else {
            reply.status(404);
          }
        } else {
          const pagePath = String(await fs$.promises.realpath(pathname));
          if (path.extname(pagePath) === '.mdx') {
            reply.header('Content-Type', 'text/mdx');
          } else if (path.extname(pagePath) === '.json') {
            reply.header('Content-Type', 'application/json');
          } else if (path.extname(pagePath) === '.xml') {
            reply.header('Content-Type', 'application/xml');
          }
          const result = await fs$.promises.readFile(pathname);
          reply.send(result);
        }
      } else {
        reply.status(404);
      }
    } catch (e) {
      console.error(e);
      reply.status(500);
    }
  });
}

// Most importantly, use declaration merging to add the custom property to the Fastify type system
declare module 'fastify' {
  interface FastifyInstance {
    mosaic: FastifyMosaic;
  }
}

export default fp(fastifyMosaic, {
  fastify: '5.x',
  name: 'fastify-mosaic'
});

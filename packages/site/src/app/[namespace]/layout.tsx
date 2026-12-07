/**
 * Persistent layout for a leading URL segment (`/mosaic/...`).
 *
 * The segment is a rendering boundary, not a source namespace: sources
 * may omit their URL prefix, and aliases may live at the site root.
 * The segment page and required catch-all use the same content loaders.
 *
 * Next.js keeps this layout mounted while the reader navigates within
 * the namespace, so it loads the data shared by every page of the
 * namespace once — its shared config (header, footer, menus,
 * writability) — and renders the persistent
 * header through `<NamespaceFrame>`. Pages also load their resolved config
 * so folder and page overrides can replace this fallback.
 *
 * In active mode these reads hit the content server on full page loads
 * and refreshes only; client-side navigation within the namespace
 * doesn't re-run this layout.
 */
import { getSharedConfig, resolveMosaicMode } from '@jpmorganchase/mosaic-site-middleware';

import { withCapabilityBypass } from '../../lib/capabilities';
import { loadFrameConfigBaseline } from '../../lib/frameConfig';
import { NamespaceFrame } from './NamespaceFrame';

export default async function NamespaceLayout({
  children,
  params
}: {
  children: React.ReactNode;
  params: Promise<{ namespace: string }>;
}) {
  const { namespace } = await params;
  const { mode, contentUrl } = resolveMosaicMode();
  // `getSharedConfig` reads the config of a page's folder, so ask for a
  // page directly in the namespace folder.
  const framePath = `/${encodeURIComponent(namespace)}/index`;
  const configBaseline = await loadFrameConfigBaseline(framePath, mode, contentUrl);
  const sharedConfig =
    configBaseline?.config ??
    (await getSharedConfig(framePath, mode, contentUrl).catch(() => undefined));

  return (
    <NamespaceFrame
      data={{
        route: `/${namespace}/index`,
        sharedConfig: withCapabilityBypass(sharedConfig),
        configBaseline
      }}
    >
      {children}
    </NamespaceFrame>
  );
}

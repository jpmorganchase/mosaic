'use client';

import { useCallback, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ConfigTransportBoundary } from '@jpmorganchase/mosaic-store/frame';
import type { ConfigPacket } from '@jpmorganchase/mosaic-store/config-transport';

/** Recover an outdated persistent layout without applying its stale values. */
export function PageConfigBoundary({
  packets,
  pathname,
  children
}: {
  packets: Record<string, ConfigPacket>;
  pathname: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const refresh = useCallback(() => router.refresh(), [router]);
  return (
    <ConfigTransportBoundary
      packets={packets}
      onMismatch={refresh}
      fallback={
        <p role="status">
          Refreshing page configuration. <a href={pathname}>Reload this page</a>
        </p>
      }
    >
      {children}
    </ConfigTransportBoundary>
  );
}

'use client';

import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';

import { initializeStore, StoreProvider, type SiteState } from './store';
import {
  decodeConfig,
  type ConfigBaseline,
  type ConfigPacket,
  type ConfigRecord
} from './configTransport';

export type FrameValue = { header: boolean };
const FrameContext = createContext<FrameValue>({ header: false });
FrameContext.displayName = 'FrameContext';

/** Tell page layouts which chrome an enclosing frame already renders. */
export function FrameProvider({ value, children }: { value: FrameValue; children?: ReactNode }) {
  return <FrameContext.Provider value={value}>{children}</FrameContext.Provider>;
}

export function useFrame(): FrameValue {
  return useContext(FrameContext);
}

export interface NamespaceFrameData {
  /** Canonical document route paired with the fallback configuration. */
  route: string;
  sharedConfig?: SiteState['sharedConfig'];
  /** Immutable configuration used to decode page transport packets. */
  configBaseline?: ConfigBaseline;
}

type FrameHandle = {
  store: ReturnType<typeof initializeStore>;
  defaultRoute: string;
  defaultSharedConfig: SiteState['sharedConfig'] | undefined;
  configBaseline: ConfigBaseline | undefined;
  setIsEditing: (isEditing: boolean) => void;
};
const PersistentFrameContext = createContext<FrameHandle | undefined>(undefined);
PersistentFrameContext.displayName = 'PersistentFrameContext';
const FRAME_RENDERS_HEADER = { header: true };

/**
 * Persistent header state, independent of the page store. Fallback data seeds
 * the first render; FrameSync owns page overrides and restoring the fallback.
 */
export function PersistentFrame({
  data,
  renderHeader,
  children
}: {
  data: NamespaceFrameData;
  renderHeader: (state: { isEditing: boolean }) => ReactNode;
  children: ReactNode;
}) {
  const [store] = useState(() => initializeStore(data));
  const [isEditing, setIsEditing] = useState(false);
  const handle = useMemo(
    () => ({
      store,
      defaultRoute: data.route,
      defaultSharedConfig: data.sharedConfig,
      configBaseline: data.configBaseline,
      setIsEditing
    }),
    [store, data.route, data.sharedConfig, data.configBaseline]
  );
  return (
    <PersistentFrameContext.Provider value={handle}>
      <StoreProvider value={store}>{renderHeader({ isEditing })}</StoreProvider>
      <FrameProvider value={FRAME_RENDERS_HEADER}>{children}</FrameProvider>
    </PersistentFrameContext.Provider>
  );
}

/** Sync the canonical page route/config before paint. A no-op outside a frame. */
export function FrameSync({
  route,
  sharedConfig,
  sharedConfigKey,
  isEditing = false
}: {
  route?: string;
  sharedConfig?: SiteState['sharedConfig'];
  sharedConfigKey?: string;
  isEditing?: boolean;
}) {
  const frame = useContext(PersistentFrameContext);
  const transported = useTransportConfig(sharedConfigKey);
  const pageConfig = sharedConfigKey === undefined ? sharedConfig : transported;
  useLayoutEffect(() => {
    if (!frame) return;
    frame.store.setState({
      route: route ?? frame.defaultRoute,
      // An error/missing page may retain old layout chrome, but only a fresh
      // page configuration can assert writable ownership of the current route.
      sharedConfig: pageConfig ?? { ...frame.defaultSharedConfig, sourceCapabilities: undefined }
    });
  }, [frame, route, pageConfig]);
  useLayoutEffect(() => {
    frame?.setIsEditing(isEditing);
  }, [frame, isEditing]);
  return null;
}

const TransportConfigContext = createContext<Record<string, ConfigRecord> | undefined>(undefined);

/** Read a named packet only within a successfully decoded page boundary. */
export function useTransportConfig(key?: string): ConfigRecord | undefined {
  const values = useContext(TransportConfigContext);
  if (key === undefined) return undefined;
  if (!values || !Object.prototype.hasOwnProperty.call(values, key)) {
    throw new Error(`Missing configuration transport packet: ${key}`);
  }
  return values[key];
}

/**
 * Decode against immutable layout props, never the mutable header store.
 * A stale layout cannot supply page state or retain writable capability.
 * Hosts own recovery (for example one router refresh) and its fallback UI.
 */
export function ConfigTransportBoundary({
  packets,
  onMismatch,
  fallback = null,
  children
}: {
  packets: Record<string, ConfigPacket>;
  onMismatch?: () => void;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const frame = useContext(PersistentFrameContext);
  const baseline = frame?.configBaseline;
  const values = useMemo(() => {
    const entries: [string, ConfigRecord][] = [];
    for (const [key, packet] of Object.entries(packets)) {
      const config = decodeConfig(packet, baseline);
      if (config === undefined) return undefined;
      entries.push([key, config]);
    }
    return Object.fromEntries(entries);
  }, [packets, baseline]);
  const attempted = useRef<string | undefined>(undefined);
  const mismatchKey = JSON.stringify([
    baseline?.id,
    ...Object.values(packets).map(packet => (packet.kind === 'delta' ? packet.baselineId : null))
  ]);
  useLayoutEffect(() => {
    if (values !== undefined) {
      attempted.current = undefined;
      return;
    }
    if (frame) {
      frame.store.setState({
        sharedConfig: { ...frame.store.getState().sharedConfig, sourceCapabilities: undefined }
      });
      frame.setIsEditing(false);
    }
    if (attempted.current === mismatchKey) return;
    attempted.current = mismatchKey;
    onMismatch?.();
  }, [values, frame, mismatchKey, onMismatch]);
  if (values === undefined) return fallback;
  return (
    <TransportConfigContext.Provider value={values}>{children}</TransportConfigContext.Provider>
  );
}

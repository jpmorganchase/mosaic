export type ConfigRecord = Record<string, unknown>;
export type ConfigBaseline = { id: string; config: ConfigRecord };
export type ConfigPacket =
  | { kind: 'full'; config: ConfigRecord }
  | {
      kind: 'delta';
      baselineId: string;
      replacements: ConfigRecord;
      removedKeys: string[];
    };

const owns = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);

// Snapshot JSON only: avoid treating lossy JSON serialization as equality.
function isJson(value: unknown, ancestors = new Set<object>()): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value) && !Object.is(value, -0);
  if (typeof value !== 'object' || ancestors.has(value)) return false;
  if (
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  )
    return false;
  if (Object.getOwnPropertySymbols(value).length) return false;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const keys = Object.keys(value);
  if (
    Array.isArray(value) &&
    (keys.length !== value.length || keys.some((key, index) => key !== String(index)))
  )
    return false;
  if (
    Object.keys(descriptors).some(
      key =>
        !(Array.isArray(value) && key === 'length') &&
        (!descriptors[key].enumerable || !owns(descriptors[key], 'value'))
    )
  )
    return false;
  const next = new Set(ancestors);
  next.add(value);
  return keys.every(key => isJson((value as ConfigRecord)[key], next));
}

function equalJson(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object')
    return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every(
      key =>
        owns(right, key) && equalJson((left as ConfigRecord)[key], (right as ConfigRecord)[key])
    )
  );
}

/** Build a shallow packet; nested values are replaced whole, never merged. */
export function encodeConfig(
  config: ConfigRecord,
  baseline?: ConfigBaseline,
  options?: { alwaysSendKeys?: string[] }
): ConfigPacket {
  const full: ConfigPacket = { kind: 'full', config: { ...config } };
  if (!baseline || !isJson(config) || !isJson(baseline.config)) return full;
  const forced = new Set(options?.alwaysSendKeys);
  const replacements: ConfigRecord = {};
  for (const key of Object.keys(config)) {
    if (
      forced.has(key) ||
      !owns(baseline.config, key) ||
      !equalJson(config[key], baseline.config[key])
    ) {
      Object.defineProperty(replacements, key, {
        value: config[key],
        enumerable: true,
        configurable: true,
        writable: true
      });
    }
  }
  const delta: ConfigPacket = {
    kind: 'delta',
    baselineId: baseline.id,
    replacements,
    removedKeys: Object.keys(baseline.config).filter(key => !owns(config, key))
  };
  const utf8 = new TextEncoder();
  return utf8.encode(JSON.stringify(delta)).byteLength <
    utf8.encode(JSON.stringify(full)).byteLength
    ? delta
    : full;
}

export function decodeConfig(
  packet: ConfigPacket,
  baseline?: ConfigBaseline
): ConfigRecord | undefined {
  if (packet.kind === 'full') return { ...packet.config };
  if (!baseline || baseline.id !== packet.baselineId) return undefined;
  const config = { ...baseline.config };
  for (const key of packet.removedKeys) delete config[key];
  return { ...config, ...packet.replacements };
}

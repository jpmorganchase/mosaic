import { describe, expect, test } from 'vitest';

import { decodeConfig, encodeConfig } from '../configTransport';

const shared = { sidebar: Array.from({ length: 100 }, (_, i) => ({ title: `Page ${i}` })) };
const baseline = { id: 'shared', config: { ...shared, removed: true, nested: { a: 1, b: 2 } } };

describe('configuration transport', () => {
  test('round trips null, arrays and removals with shallow nested replacement', () => {
    const config = { ...shared, nested: { a: null }, list: [1, null, { x: true }] };
    const packet = encodeConfig(config, baseline);
    expect(packet.kind).toBe('delta');
    expect(decodeConfig(packet, baseline)).toEqual(config);
    expect(decodeConfig(packet, baseline)).not.toHaveProperty('removed');
    expect(decodeConfig(packet, baseline)?.nested).toEqual({ a: null });
  });

  test('requires the matching baseline only for delta packets', () => {
    const packet = encodeConfig(baseline.config, baseline);
    expect(packet.kind).toBe('delta');
    expect(decodeConfig(packet)).toBeUndefined();
    expect(decodeConfig(packet, { ...baseline, id: 'wrong' })).toBeUndefined();
    const full = encodeConfig({ value: null });
    expect(full.kind).toBe('full');
    expect(decodeConfig(full)).toEqual({ value: null });
  });

  test('falls back to full when delta overhead is larger', () => {
    expect(encodeConfig({ x: 1 }, { id: 'base', config: {} }).kind).toBe('full');
  });

  test('compares equal nested JSON structurally and does not mutate shared objects', () => {
    const config = JSON.parse(JSON.stringify(baseline.config));
    const before = JSON.stringify(baseline);
    const packet = encodeConfig(config, baseline);
    expect(packet).toEqual({
      kind: 'delta',
      baselineId: 'shared',
      replacements: {},
      removedKeys: []
    });
    const decoded = decodeConfig(packet, baseline);
    expect(decoded).toEqual(config);
    expect(decoded).not.toBe(baseline.config);
    expect(JSON.stringify(baseline)).toBe(before);
    expect(encodeConfig(baseline.config, baseline)).toEqual(packet);
  });

  test('always sends present keys but removes absent keys only through actual difference', () => {
    const base = { id: 'base', config: { ...shared, sourceCapabilities: { copy: true } } };
    const packet = encodeConfig(base.config, base, { alwaysSendKeys: ['sourceCapabilities'] });
    expect(packet).toEqual({
      kind: 'delta',
      baselineId: 'base',
      replacements: { sourceCapabilities: { copy: true } },
      removedKeys: []
    });
    const absent = encodeConfig(shared, base, {
      alwaysSendKeys: ['sourceCapabilities', 'missing']
    });
    expect(absent).toEqual({
      kind: 'delta',
      baselineId: 'base',
      replacements: {},
      removedKeys: ['sourceCapabilities']
    });
  });

  test.each([undefined, new Date('2026-01-01'), Infinity, NaN, -0, () => true])(
    'uses full packets for values with lossy JSON semantics: %s',
    value => {
      const config = { ...shared, nested: { value } };
      expect(encodeConfig(config, { id: 'base', config }).kind).toBe('full');
      expect(encodeConfig(shared, { id: 'base', config }).kind).toBe('full');
    }
  );

  test('nested object key order does not create replacements', () => {
    const base = { id: 'base', config: { ...shared, nested: { a: 1, b: 2 } } };
    expect(encodeConfig({ ...shared, nested: { b: 2, a: 1 } }, base)).toEqual({
      kind: 'delta',
      baselineId: 'base',
      replacements: {},
      removedKeys: []
    });
  });

  test('preserves independently authored configurations', () => {
    const authored = { ...shared, title: 'Authored', nested: { a: 9 } };
    const effective = { ...shared, title: 'Effective', sourceCapabilities: { copy: false } };
    expect(decodeConfig(encodeConfig(authored, baseline), baseline)).toEqual(authored);
    expect(decodeConfig(encodeConfig(effective, baseline), baseline)).toEqual(effective);
  });

  test('compares UTF-8 bytes when removed keys contain non-ASCII text', () => {
    const config = { retained: 'a'.repeat(120) };
    const base = { id: 'b', config: { ...config, ['界'.repeat(40)]: 'removed' } };
    const packet = encodeConfig(config, base);
    expect(packet.kind).toBe('full');
    expect(decodeConfig(packet, base)).toEqual(config);
  });

  test('preserves own prototype-like keys without changing prototypes', () => {
    const config = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"name":"safe"}}');
    const base = { id: 'base', config: { ...shared, ...config } };
    const changed = { ...shared, ...JSON.parse('{"__proto__":null,"constructor":[1]}') };
    const decoded = decodeConfig(encodeConfig(changed, base), base)!;
    expect(decoded).toEqual(changed);
    expect(Object.prototype.hasOwnProperty.call(decoded, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(decoded)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(decodeConfig(encodeConfig(config))).toEqual(config);
  });
});

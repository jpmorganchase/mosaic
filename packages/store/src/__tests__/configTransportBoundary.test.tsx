import React from 'react';
import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { ConfigTransportBoundary, PersistentFrame, FrameSync, useTransportConfig } from '../frame';
import { useStore } from '../store';

const config = { header: { title: 'Baseline' }, sourceCapabilities: { writable: true } };
const packet = {
  kind: 'delta' as const,
  baselineId: 'generation-a',
  replacements: { header: { title: 'Page' }, sourceCapabilities: { writable: false } },
  removedKeys: []
};

function PageProbe() {
  return <output aria-label="page">{JSON.stringify(useTransportConfig('resolved'))}</output>;
}

function HeaderProbe() {
  const current = useStore(state => state.sharedConfig);
  return <output aria-label="header">{JSON.stringify(current)}</output>;
}

function view(id: string, onMismatch = vi.fn(), fallback = <p>Refresh needed</p>) {
  return (
    <PersistentFrame
      data={{ route: '/docs/index', sharedConfig: config, configBaseline: { id, config } }}
      renderHeader={() => <HeaderProbe />}
    >
      <ConfigTransportBoundary
        packets={{ resolved: packet }}
        onMismatch={onMismatch}
        fallback={fallback}
      >
        <PageProbe />
        <FrameSync route="/docs/page" sharedConfigKey="resolved" />
      </ConfigTransportBoundary>
    </PersistentFrame>
  );
}

describe('configuration transport boundary', () => {
  test('reconstructs before the server render without changing the baseline', () => {
    const html = renderToString(view('generation-a'));
    expect(html).toContain('&quot;title&quot;:&quot;Page&quot;');
    expect(html).toContain('&quot;writable&quot;:false');
    expect(config.header.title).toBe('Baseline');
    expect(config.sourceCapabilities.writable).toBe(true);
  });

  test('shares the decoded configuration with page consumers and frame sync', () => {
    render(view('generation-a'));
    expect(screen.getByLabelText('page')).toHaveTextContent('"title":"Page"');
    expect(screen.getByLabelText('header')).toHaveTextContent('"writable":false');
  });

  test('refuses a stale baseline, removes frame writability and attempts recovery once', () => {
    const recover = vi.fn();
    const { rerender } = render(view('generation-b', recover));
    expect(screen.queryByLabelText('page')).not.toBeInTheDocument();
    expect(screen.getByText('Refresh needed')).toBeVisible();
    expect(screen.getByLabelText('header')).not.toHaveTextContent('"writable":true');
    expect(recover).toHaveBeenCalledTimes(1);
    rerender(view('generation-b', recover));
    expect(recover).toHaveBeenCalledTimes(1);
    rerender(view('generation-a', recover));
    expect(screen.getByLabelText('page')).toHaveTextContent('"title":"Page"');
    expect(screen.getByLabelText('header')).toHaveTextContent('"writable":false');
  });

  test('accepts full configuration outside a persistent frame', () => {
    render(
      <ConfigTransportBoundary packets={{ resolved: { kind: 'full', config } }}>
        <PageProbe />
      </ConfigTransportBoundary>
    );
    expect(screen.getByLabelText('page')).toHaveTextContent('"title":"Baseline"');
  });

  test('restores fallback chrome without restoring stale write capabilities on an error', () => {
    const { rerender } = render(view('generation-a'));
    rerender(
      <PersistentFrame
        data={{ route: '/docs/index', sharedConfig: config }}
        renderHeader={() => <HeaderProbe />}
      >
        <FrameSync />
      </PersistentFrame>
    );
    expect(screen.getByLabelText('header')).toHaveTextContent('"title":"Baseline"');
    expect(screen.getByLabelText('header')).not.toHaveTextContent('"writable":true');
  });
});

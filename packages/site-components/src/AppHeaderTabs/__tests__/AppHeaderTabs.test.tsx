import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { AppHeaderTabs } from '../index';
import { TabMenuItemType } from '@jpmorganchase/mosaic-components';

const route = vi.hoisted(() => ({ pathname: '/mosaic/getting-started/index' }));
vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname,
  useRouter: () => ({ push: vi.fn() })
}));
const menu = [
  { type: TabMenuItemType.LINK, title: 'Getting Started', link: '/mosaic/getting-started/index' },
  { type: TabMenuItemType.LINK, title: 'Configure', link: '/mosaic/configure/index' }
];

test('reference-site index tab remains active after navigating to a sidebar child', async () => {
  const { rerender } = render(<AppHeaderTabs menu={menu} />);
  await waitFor(() =>
    expect(screen.getByRole('link', { name: 'Getting Started' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  );
  route.pathname = '/mosaic/getting-started/create-a-site';
  rerender(<AppHeaderTabs menu={menu} />);
  await waitFor(() =>
    expect(screen.getByRole('link', { name: 'Getting Started' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  );
});

test('folder-link control remains active for child navigation', async () => {
  route.pathname = '/mosaic/getting-started/create-a-site';
  render(<AppHeaderTabs menu={[{ ...menu[0], link: '/mosaic/getting-started' }]} />);
  await waitFor(() =>
    expect(screen.getByRole('link', { name: 'Getting Started' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  );
});

test.each([
  ['/mosaic/getting-started/index', '/mosaic/getting-started/create-a-site'],
  ['/mosaic/getting-started/', '/mosaic/getting-started'],
  ['/mosaic/getting-started/index/', '/mosaic/getting-started/create-a-site']
])('dropdown link %s remains selected on route %s', async (link, pathname) => {
  route.pathname = pathname;
  render(
    <AppHeaderTabs
      menu={[
        {
          type: TabMenuItemType.MENU,
          title: 'Docs',
          links: [{ ...menu[0], link }],
          onSelect: vi.fn()
        }
      ]}
    />
  );
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Docs' })).toHaveClass('saltNavigationItem-active')
  );
});

test.each([
  ['/mosaic/getting-started/index', '/mosaic/getting-started/create-a-site', 'Docs'],
  ['/mosaic/getting-started/index', '/mosaic/getting-started', 'Docs'],
  ['/mosaic/getting-started/', '/mosaic/getting-started', 'Docs'],
  ['/mosaic/getting-started/index/', '/mosaic/getting-started/create-a-site', 'Docs'],
  ['/mosaic/getting-started', '/mosaic/getting-started-other/page', 'Home'],
  ['/mosaic/getting-started/index', '/mosaic/getting-started-other/page', 'Home'],
  ['/mosaic/getting-started', '/mosaic/getting-started/nested/page', 'Nested'],
  ['/mosaic/getting-started/index', '/mosaic/getting-started/nested/index', 'Nested'],
  ['/mosaic/getting-started', '/unrelated/page', 'Home'],
  ['/mosaic/getting-started', '/', 'Home']
])('selects the closest tab for link %s and route %s', async (link, pathname, selected) => {
  route.pathname = pathname;
  render(
    <AppHeaderTabs
      menu={[
        { type: TabMenuItemType.LINK, title: 'Home', link: '/' },
        { type: TabMenuItemType.LINK, title: 'Docs', link },
        {
          type: TabMenuItemType.LINK,
          title: 'Nested',
          link: '/mosaic/getting-started/nested/index'
        }
      ]}
    />
  );
  await waitFor(() =>
    expect(screen.getByRole('link', { name: selected })).toHaveAttribute('aria-current', 'page')
  );
  expect(screen.getByRole('link', { name: 'Docs' })).toHaveAttribute('href', link);
});

test('an index landing alias can provide the root fallback', async () => {
  route.pathname = '/unrelated/page';
  render(<AppHeaderTabs menu={[{ type: TabMenuItemType.LINK, title: 'Home', link: '/index' }]} />);
  await waitFor(() =>
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
  );
});

test('trailing-slash folder links still select their children', async () => {
  route.pathname = '/mosaic/getting-started/create-a-site';
  render(<AppHeaderTabs menu={[{ ...menu[0], link: '/mosaic/getting-started/' }]} />);
  await waitFor(() =>
    expect(screen.getByRole('link', { name: 'Getting Started' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  );
});

test('an exact dropdown link takes priority over an earlier containing tab', async () => {
  route.pathname = '/mosaic/getting-started/nested';
  render(
    <AppHeaderTabs
      menu={[
        { ...menu[0], link: '/mosaic/getting-started' },
        {
          type: TabMenuItemType.MENU,
          title: 'Exact',
          links: [{ ...menu[0], link: route.pathname }],
          onSelect: vi.fn()
        }
      ]}
    />
  );
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Exact' })).toHaveClass('saltNavigationItem-active')
  );
  expect(screen.getByRole('link', { name: 'Getting Started' })).not.toHaveAttribute('aria-current');
});

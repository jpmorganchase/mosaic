'use client';

import React, { startTransition, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { hasProtocol, TabsBase, TabMenuItemType } from '@jpmorganchase/mosaic-components';
import type { TabsMenu, TabsMenuButtonItem, TabsLinkItem } from '@jpmorganchase/mosaic-components';

import { useWindowResize, Size } from './useWindowResize';

export type { TabsMenu } from '@jpmorganchase/mosaic-components';

// Index pages represent their containing folder when selecting a header tab.
// Keep the original link for navigation and exact-match priority.
function selectionPath(link: string) {
  const path = link.replace(/\/+$/, '') || '/';
  return path.endsWith('/index') ? path.slice(0, -'/index'.length) || '/' : path;
}

function containsRoute(link: string, route: string) {
  return route === link || route.startsWith(link.endsWith('/') ? link : `${link}/`);
}

function resolveSelectedIndex(menu, itemPath) {
  let selectedIndex = -1;
  let longestMatch = 0;
  for (let i = 0; i < menu.length; i++) {
    const item: TabsMenuButtonItem | TabsLinkItem = menu[i];
    if (item.type === TabMenuItemType.MENU) {
      for (const { link: subLink } of item.links) {
        // If menu link matches the current route - we can return this index
        if (subLink === itemPath) {
          return i;
        }
        // If current item is contained within part of route (e.g. /case-studies when route is /case-studies/item)
        // and the link will be the longest matching one we've seen so far (longest means closest match)
        const path = selectionPath(subLink);
        if (containsRoute(path, itemPath) && path.length > longestMatch) {
          selectedIndex = i;
          longestMatch = path.length;
        }
      }
    } else {
      // If menu link matches the current route - we can return this index
      if (item.link === itemPath) {
        return i;
      }
      // If current item is contained within part of route (e.g. /case-studies when route is /case-studies/item)
      // and the link will be the longest matching one we've seen so far (longest means closest match)
      const path = selectionPath(item.link);
      if (containsRoute(path, itemPath) && path.length > longestMatch) {
        selectedIndex = i;
        longestMatch = path.length;
      }
    }
  }
  return selectedIndex;
}

export function AppHeaderTabs({ menu = [] }: { menu: TabsMenu }) {
  const router = useRouter();
  const pathname = usePathname();
  const size: Size = useWindowResize();
  const getSelectedTabIndex = React.useCallback(
    itemPath => resolveSelectedIndex(menu, itemPath),
    [menu]
  );

  const [selectionIndex, setSelectionIndex] = useState(() => -1);

  // App Router has no `router.events` — recompute on every pathname change,
  // which fires after every client navigation completes.
  useEffect(() => {
    if (pathname && size?.width) {
      setSelectionIndex(getSelectedTabIndex(pathname));
    }
  }, [pathname, size, getSelectedTabIndex]);

  const handleMenuSelect = (_event, sourceItem) => {
    const { link } = sourceItem as TabsLinkItem;
    if (hasProtocol(link)) {
      window.open(link, '_blank');
      return;
    }
    // Wrap the imperative navigation in a React transition. `<Link>`
    // does this automatically — `router.push` does not. Without the
    // transition wrap the App Router commits the destination route
    // synchronously, which tears down the current page subtree before
    // the new RSC payload is ready and produces a one-frame flash of
    // blank chrome. The transition keeps the old subtree committed
    // until React has the new tree in hand, then swaps without a gap.
    startTransition(() => {
      router.push(link);
    });
  };
  const linkedMenu = menu.map(menuItem => {
    if (menuItem.type === TabMenuItemType.MENU) {
      return { ...menuItem, onSelect: handleMenuSelect };
    }
    return menuItem;
  });
  return <TabsBase menu={linkedMenu} selectedIndex={selectionIndex} />;
}

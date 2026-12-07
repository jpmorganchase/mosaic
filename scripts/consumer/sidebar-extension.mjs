import path from 'node:path';
import { compareSidebarNodes } from '@jpmorganchase/mosaic-plugins/sidebar';

// Salt owns metadata and comparison policy. Mosaic owns traversal, refs and writes.
export default function createSidebarExtension({ pages }) {
  const groupMetadata = new Map();
  for (const page of pages) {
    const directory = path.posix.dirname(page.fullPath);
    const metadata = groupMetadata.get(directory) ?? {};
    if (page.sidebar?.groupPriority != null) metadata.priority = page.sidebar.groupPriority;
    if (page.data?.groupStatus) metadata.status = page.data.groupStatus;
    groupMetadata.set(directory, metadata);
  }
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return {
    transformPage: (node, page) =>
      page.data?.status ? { ...node, data: { ...node.data, status: page.data.status } } : node,
    transformGroup: (node, { fullPath }) => {
      const metadata = groupMetadata.get(fullPath);
      return {
        ...node,
        ...(metadata?.priority != null && { priority: metadata.priority }),
        data: metadata?.status ? { status: metadata.status } : {}
      };
    },
    compareNodes: (a, b) =>
      compareSidebarNodes(a, b) || collator.compare(a.name ?? '', b.name ?? '')
  };
}

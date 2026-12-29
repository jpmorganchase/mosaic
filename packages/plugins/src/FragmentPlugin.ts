import path from 'node:path';
import type { Page, Plugin as PluginType } from '@jpmorganchase/mosaic-types';
import { remark } from 'remark';
import remarkMdx from 'remark-mdx';
import remarkDirective from 'remark-directive';
import type { Node } from 'unist';
import { visit } from 'unist-util-visit';
import type { RootContent, Root } from 'mdast';
import { TextDirective, LeafDirective, ContainerDirective } from 'mdast-util-directive';
import PluginError from './utils/PluginError.js';
import { createPageTest } from './utils/createPageTest.js';

function isDirective(node: Node): node is TextDirective | LeafDirective | ContainerDirective {
  return (
    node.type === 'containerDirective' ||
    node.type === 'leafDirective' ||
    node.type === 'textDirective'
  );
}

const processor = remark().use(remarkMdx).use(remarkDirective);
const META_EXPRESSION = /^\s*meta((?:\.[A-Za-z_$][\w$]*)+)\s*$/;

function fragmentContent(page: Page) {
  const { content } = page;
  if (!content?.includes('meta.')) return content;

  let tree: Root;
  try {
    tree = processor.parse(content);
  } catch {
    // The page's own pass reports parse errors against its path.
    return content;
  }

  // Only edit expression spans in the embedded copy. Keep all other MDX verbatim.
  let result = '';
  let offset = 0;
  visit(tree, node => {
    if (node.type !== 'mdxTextExpression' && node.type !== 'mdxFlowExpression') return;
    const match = META_EXPRESSION.exec(node.value);
    if (!match) return;

    let value: unknown = page;
    for (const key of match[1].slice(1).split('.')) {
      value =
        value && typeof value === 'object' && Object.hasOwn(value, key)
          ? (value as Record<string, unknown>)[key]
          : undefined;
    }
    // Missing and non-text values render nothing, never the host's metadata.
    const text = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    result += content.slice(offset, node.position.start.offset);
    // Keep MDX punctuation, newlines and module declarations literal.
    result += text.replace(
      /[^\p{L}\p{N} ]|^ | $|\be(?=xport\b)|\bi(?=mport\b)/gu,
      char => `&#${char.codePointAt(0)};`
    );
    offset = node.position.end.offset;
  });
  return result + content.slice(offset);
}

function processFragments(
  tree: Root,
  pages: Page[],
  isNonHiddenPage: (path: string) => boolean,
  fullPath: string
) {
  visit(tree, (node, index, parent) => {
    if (isDirective(node)) {
      if (node.name !== 'fragment') return;
      const attributes = node.attributes ?? {};
      const { src } = attributes;

      if (!src) {
        console.error(
          `[Mosaic][Plugin-Fragment] Fragment directive in '${fullPath}' requires a 'src' attribute. Skipping.`
        );
        return;
      }

      const fragmentFullPath = path.posix.join(path.dirname(fullPath), src);
      const isHidden = !isNonHiddenPage(fragmentFullPath);
      const fragmentPage = pages.find(page => page.fullPath === fragmentFullPath);
      if (isHidden || !fragmentPage) {
        console.warn(
          `[Mosaic][Plugin-Fragment] Invalid file reference in '${fullPath}': '${node.attributes.src}'. Skipping.`
        );
      } else {
        // Create a new node with the content from fragmentPage.content
        const newNode: RootContent = {
          type: 'html',
          value: fragmentContent(fragmentPage)
        };
        // Replace the original node with the newNode in the tree
        parent.children.splice(index, 1, newNode);
      }
    }
  });
}

const FragmentPlugin: PluginType = {
  async $afterSource(pages, { ignorePages, pageExtensions }) {
    const isNonHiddenPage = createPageTest(ignorePages, pageExtensions);
    const failures: { fullPath: string; message: string }[] = [];
    for (const page of pages) {
      const { fullPath } = page;
      if (!isNonHiddenPage(fullPath)) {
        continue;
      }
      try {
        const tree = processor.parse(page.content);
        processFragments(tree, pages, isNonHiddenPage, fullPath);
        page.content = processor.stringify(tree);
      } catch (e) {
        // Carry on, so one page that can't be parsed doesn't stop
        // fragments expanding in every page after it.
        failures.push({ fullPath, message: e.message });
      }
    }

    if (failures.length > 0) {
      // Pages are updated in place, so the pages expanded above keep their
      // content even though the plugin reports an error.
      throw new PluginError(
        `Unable to expand fragments in ${failures.length} page(s):\n${failures
          .map(({ fullPath, message }) => `  - ${fullPath}: ${message}`)
          .join('\n')}`,
        failures[0].fullPath
      );
    }

    return pages;
  }
};

export default FragmentPlugin;

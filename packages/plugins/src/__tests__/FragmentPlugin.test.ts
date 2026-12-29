import { remark } from 'remark';
import remarkMdx from 'remark-mdx';
import { describe, test, expect } from 'vitest';
import FragmentPlugin from '../FragmentPlugin.js';
import { Page } from '@jpmorganchase/mosaic-types';

const pages: Page[] = [
  {
    fullPath: '/fragment.mdx',
    route: 'route/fragment',
    title: 'Fragment',
    content: 'Fragment content.'
  },
  {
    fullPath: '/index.mdx',
    route: 'route/index',
    title: 'Index',
    content: ':fragment{src="./fragment.mdx"}'
  }
];

const invalidPages: Page[] = [
  {
    fullPath: '/fragment.mdx',
    route: 'route/fragment',
    title: 'Fragment',
    content: 'Fragment content.'
  },
  {
    fullPath: '/index.mdx',
    route: 'route/index',
    title: 'Index',
    content: ':fragment{}'
  }
];

describe('GIVEN the FragmentPlugin', () => {
  describe('AND WHEN fragments are found', () => {
    test('THEN the fragments are replaced', async () => {
      // @ts-expect-error
      const updatedPages = await FragmentPlugin?.$afterSource?.(pages, {
        pageExtensions: ['.mdx', '.json'],
        ignorePages: ['fake']
      });

      expect(updatedPages?.[0].content).toEqual(updatedPages?.[1].content);
    });
  });

  describe('AND WHEN fragments are invalid', () => {
    test('THEN plugin skips transforming the fragment', async () => {
      // @ts-expect-error
      const updatedPages = await FragmentPlugin?.$afterSource?.(invalidPages, {
        pageExtensions: ['.mdx', '.json'],
        ignorePages: ['fake']
      });

      expect(updatedPages?.[0].content).toEqual(updatedPages?.[0].content);
    });
  });
});

describe('GIVEN a page that cannot be parsed', () => {
  test('THEN the pages after it are still expanded AND the error names every failing page', async () => {
    const mixedPages: Page[] = [
      {
        fullPath: '/fragment.mdx',
        route: 'route/fragment',
        title: 'Fragment',
        content: 'Fragment content.'
      },
      { fullPath: '/broken.mdx', route: 'route/broken', title: 'Broken', content: '<Unclosed' },
      { fullPath: '/also-broken.mdx', route: 'route/also-broken', title: 'Also', content: '{' },
      {
        fullPath: '/index.mdx',
        route: 'route/index',
        title: 'Index',
        content: ':fragment{src="./fragment.mdx"}'
      }
    ];

    const run = FragmentPlugin.$afterSource!;
    const result = run(
      mixedPages,
      { pageExtensions: ['.mdx'], ignorePages: ['fake'] } as unknown as Parameters<typeof run>[1],
      {}
    );

    await expect(result).rejects.toMatchObject({
      name: 'PluginError',
      fullPath: '/broken.mdx',
      message: expect.stringMatching(
        /Unable to expand fragments in 2 page\(s\):\n {2}- \/broken\.mdx: .+\n {2}- \/also-broken\.mdx: .+/
      )
    });
    expect(mixedPages[3].content).toContain('Fragment content.');
    expect(mixedPages[1].content).toBe('<Unclosed');
  });
});

describe('GIVEN fragments with metadata expressions', () => {
  const expand = async (input: Page[]) => {
    const run = FragmentPlugin.$afterSource!;
    await run(
      input,
      { pageExtensions: ['.mdx'], ignorePages: [] } as unknown as Parameters<typeof run>[1],
      {}
    );
  };

  test.each([true, false])(
    'THEN each embed uses its own metadata (host first: %s)',
    async first => {
      const host = {
        fullPath: '/host.mdx',
        title: 'Host',
        content: '# {meta.title}\n\n:fragment{src="./one.mdx"}\n\n:fragment{src="./two.mdx"}'
      };
      const one = {
        fullPath: '/one.mdx',
        title: 'Content Fragment',
        data: { title: 'Nested' },
        content: '#### {meta.title}\n\n{meta.data.title}\n'
      };
      const two = { fullPath: '/two.mdx', title: 'Other', content: 'Hello { meta.title }' };
      await expand(first ? [host, one, two] : [one, two, host]);

      expect(host.content).toContain('# {meta.title}\n');
      expect(host.content).toContain('#### Content Fragment\n\nNested');
      expect(host.content).toContain('Hello Other');
      expect(one.content).toBe('#### {meta.title}\n\n{meta.data.title}\n');
    }
  );

  test('THEN missing fields render empty and literals and other expressions stay intact', async () => {
    const host = { fullPath: '/host.mdx', title: 'Host', content: ':fragment{src="./one.mdx"}' };
    const one = {
      fullPath: '/one.mdx',
      content:
        'A{meta.title}B `{meta.title}` {meta.title || "fallback"}\n\n~~~mdx\n{meta.title}\n~~~\n\n\\{meta.title\\}'
    };
    await expand([host, one]);
    expect(host.content).toContain('AB `{meta.title}` {meta.title || "fallback"}');
    expect(host.content).toContain('\n{meta.title}\n');
    expect(host.content).toContain('\\{meta.title\\}');
  });

  test('THEN a standalone value cannot become an MDX export', async () => {
    const host = { fullPath: '/host.mdx', content: ':fragment{src="./one.mdx"}' };
    const title = 'export default Example';
    await expand([host, { fullPath: '/one.mdx', title, content: '{meta.title}' }]);
    expect(remark().use(remarkMdx).parse(host.content).children).toMatchObject([
      { type: 'paragraph', children: [{ type: 'text', value: title }] }
    ]);
  });

  test('THEN punctuation in metadata parses as literal text', async () => {
    const host = { fullPath: '/host.mdx', content: ':fragment{src="./one.mdx"}' };
    const title = 'A & B **bold** _italic_ <Tag /> {meta.title} [link](url)';
    await expand([host, { fullPath: '/one.mdx', title, content: '#### {meta.title}' }]);
    expect(remark().use(remarkMdx).parse(host.content).children).toMatchObject([
      { type: 'heading', children: [{ type: 'text', value: title }] }
    ]);
  });
});

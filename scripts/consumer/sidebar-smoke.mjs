import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  parseFrontmatter,
  stringifyFrontmatter
} from '@jpmorganchase/mosaic-serialisers/frontmatter';

export async function verifySidebarPlugin(cli) {
  const inputs = [
    [
      'index.mdx',
      {
        title: 'Salt',
        sidebar: { exclude: true },
        sharedConfig: { header: { title: 'Root header' }, footer: { title: 'Root footer' } }
      }
    ],
    ['about/index.mdx', { title: 'About', sidebar: { groupPriority: 7 } }],
    [
      'components/index.mdx',
      {
        title: 'Components',
        sidebar: { groupPriority: 3, exclude: true },
        sharedConfig: { header: { title: 'Components header' }, nested: 'kept' }
      }
    ],
    [
      'components/button/index.mdx',
      {
        title: 'Overview',
        sidebar: { groupLabel: 'Button' },
        data: { status: 'Release Candidate', groupStatus: 'Release Candidate' }
      }
    ],
    ['components/button/Alpha10.mdx', { title: 'Alpha10' }],
    ['components/button/alpha2.mdx', { title: 'alpha2' }],
    ['components/button/usage.mdx', { title: 'Usage', sidebar: { exclude: true } }],
    ['components/deep/nested/page.mdx', { title: 'Nested page' }]
  ];
  for (const [file, meta] of inputs) {
    const destination = path.join('sidebar-content', file);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.writeFile(destination, stringifyFrontmatter(`# Body ${file}\n`, meta));
  }
  await fs.mkdir('sidebar-other', { recursive: true });
  await fs.writeFile('sidebar-other/index.mdx', '# Other namespace\n');
  await fs.copyFile('sidebar-extension.mjs', 'sidebar extension #1.mjs');
  await fs.writeFile('invalid-sidebar-extension.mjs', 'export default {};\n');

  const config = {
    pageExtensions: ['.mdx'],
    serialisers: [],
    plugins: [
      {
        modulePath: '@jpmorganchase/mosaic-plugins/PagesWithoutFileExtPlugin',
        priority: 1,
        options: {}
      },
      {
        modulePath: '@jpmorganchase/mosaic-plugins/SharedConfigPlugin',
        priority: 3,
        options: { filename: 'shared-config.json' }
      },
      {
        modulePath: '@jpmorganchase/mosaic-plugins/SidebarPlugin',
        priority: 2,
        options: {
          rootDirGlob: 'salt',
          filename: 'sidebar.json',
          additionalReferencePaths: [['sharedConfig', 'sidebar', '$ref']]
        }
      }
    ],
    sources: [
      {
        modulePath: '@jpmorganchase/mosaic-source-local-folder',
        namespace: 'salt',
        options: { rootDir: './sidebar-content', prefixDir: 'salt', extensions: ['.mdx'] }
      },
      {
        modulePath: '@jpmorganchase/mosaic-source-local-folder',
        namespace: 'other',
        options: { rootDir: './sidebar-other', prefixDir: 'other', extensions: ['.mdx'] }
      }
    ]
  };
  for (const mode of ['file-url', 'absolute', 'invalid']) {
    const modulePath = path.resolve(
      mode === 'invalid' ? 'invalid-sidebar-extension.mjs' : 'sidebar extension #1.mjs'
    );
    config.plugins.find(
      plugin => plugin.modulePath === '@jpmorganchase/mosaic-plugins/SidebarPlugin'
    ).options.extensionModulePath =
      mode === 'file-url' ? pathToFileURL(modulePath).href : modulePath;
    await fs.writeFile(
      'sidebar.config.mjs',
      `const config=${JSON.stringify(
        config
      )}; config.serialisers=[{modulePath:'@jpmorganchase/mosaic-serialisers/mdx',filter:/\\.mdx$/}]; export default config;`
    );
    const built = spawnSync(
      process.execPath,
      [
        cli,
        'build',
        '-c',
        'sidebar.config.mjs',
        '-o',
        'output',
        '-n',
        `sidebar-${mode}`,
        '--scope',
        'salt,other'
      ],
      { encoding: 'utf8', timeout: 30_000, windowsHide: true }
    );
    assert.ifError(built.error);
    const diagnostic = built.stdout + built.stderr;
    if (mode === 'invalid') {
      assert.notEqual(built.status, 0, diagnostic);
      assert.match(diagnostic, /SidebarPlugin.*\$beforeSend/s);
      assert.match(diagnostic, /must default-export a factory function/);
      continue;
    }
    assert.equal(built.status, 0, diagnostic);
    const snapshot = `output/sidebar-${mode}`;
    const menu = JSON.parse(await fs.readFile(`${snapshot}/salt/sidebar.json`, 'utf8')).pages;
    assert.deepEqual(
      menu.map(node => node.name),
      ['About', 'Components']
    );
    assert.deepEqual(
      menu.map(node => node.priority),
      [7, 3]
    );
    const components = menu[1];
    assert.deepEqual(
      components.childNodes.map(node => node.id),
      ['/salt/components/button', '/salt/components/deep']
    );
    const button = components.childNodes[0];
    assert.equal(button.data.status, 'Release Candidate');
    assert.equal(button.childNodes[0].data.status, 'Release Candidate');
    assert.equal(button.childNodes[0].data.link, '/salt/components/button/index');
    assert.deepEqual(
      button.childNodes.map(node => node.name),
      ['Overview', 'alpha2', 'Alpha10']
    );
    assert.equal(
      components.childNodes[1].childNodes[0].childNodes[0].id,
      '/salt/components/deep/nested/page'
    );
    const files = (await fs.readdir(snapshot, { recursive: true })).map(file =>
      file.replaceAll('\\', '/')
    );
    assert.deepEqual(
      files.filter(file => file.endsWith('/sidebar.json')),
      ['salt/sidebar.json']
    );
    for (const [file, meta] of inputs) {
      const parsed = parseFrontmatter(await fs.readFile(`${snapshot}/salt/${file.toLowerCase()}`));
      assert.equal(parsed.data.title, meta.title);
      assert.equal(parsed.content, `# Body ${file}\n`);
      assert.deepEqual(parsed.data.sidebarData, menu);
      assert.deepEqual(parsed.data.sharedConfig.sidebar, menu);
      if (file === 'index.mdx') {
        assert.deepEqual(parsed.data.sharedConfig.header, { title: 'Root header' });
        assert.deepEqual(parsed.data.sharedConfig.footer, { title: 'Root footer' });
        assert.equal(parsed.data.navigation, undefined);
      }
      if (file === 'components/index.mdx') {
        assert.deepEqual(parsed.data.sharedConfig.header, { title: 'Components header' });
        assert.deepEqual(parsed.data.sharedConfig.footer, { title: 'Root footer' });
        assert.equal(parsed.data.sharedConfig.nested, 'kept');
      }
      if (file === 'about/index.mdx')
        assert.equal(parsed.data.navigation.next.route, '/salt/components/button/index');
      if (file === 'components/button/index.mdx')
        assert.equal(parsed.data.navigation.prev.route, '/salt/about/index');
      if (file === 'components/button/Alpha10.mdx')
        assert.equal(parsed.data.navigation.next.group, 'nested');
      if (file === 'components/deep/nested/page.mdx')
        assert.equal(parsed.data.navigation.prev.group, 'Button');
      if (file === 'components/button/usage.mdx') assert.equal(parsed.data.navigation, undefined);
    }
    const shared = JSON.parse(
      await fs.readFile(`${snapshot}/salt/components/shared-config.json`, 'utf8')
    ).config;
    assert.deepEqual(shared.sidebar, menu);
    assert.deepEqual(shared.header, { title: 'Components header' });
    assert.deepEqual(shared.footer, { title: 'Root footer' });
  }
  console.log(
    'SidebarPlugin consumer passed: worker factory, Salt ordering and RC badges, namespace artifact, legacy/shared refs, navigation, content and shared config'
  );
}

import { mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { compileMechanism } from '@molecular-motion/core';
import { parseMechanism } from '@molecular-motion/core/yaml';
import { buildSvgScene, exportSvg } from '@molecular-motion/svg';
import { EXAMPLES } from '../apps/demo/src/examples';
import { EXAMPLE_PAGES, REPOSITORY, SITE } from '../apps/demo/src/site/pages';
import { publish, renderPages } from './wiki.mjs';

const pages = renderPages();
const home = pages.get('Home.md');
const wiki = REPOSITORY + '/wiki/';
const blocks = (page, language) => [...pages.get(page).matchAll(/```(\w+)\n([\s\S]*?)```/g)]
  .filter(match => match[1] === language).map(match => match[2]);

it('links every guide from Home and the sidebar and keeps repository references intact', () => {
  for (const name of pages.keys()) {
    if (name.startsWith('_') || name === 'Home.md') continue;
    const url = wiki + name.slice(0, -3);
    expect(home).toContain(url + ')');
    expect(pages.get('_Sidebar.md')).toContain(url + ')');
  }
  expect(home).toContain('/blob/main/docs/actions.md');
  expect(home).toContain('https://raw.githubusercontent.com/alvaroestebanperez/molecular-motion/main/docs/assets/molecular-motion.gif');
  expect(pages.get('Contributing.md')).toContain('/tree/main/packages/core');
  expect(pages.get('Community-Gallery.md')).toContain('/blob/main/CONTRIBUTING.md#contribute-a-mechanism');
  expect(pages.get('_Footer.md')).toContain(wiki + 'Home)');
});

it('opens real gallery pages, thumbnails, viewer routes, playground steps and embeds', () => {
  const links = [...pages.values()].join('\n').matchAll(/https:\/\/molecular-motion\.alvaroesteban\.dev\/[^\s)"]*/g);
  const routes = new Set(['/app/#/visual-language', '/app/#/playground', '/examples/']);
  for (const page of EXAMPLE_PAGES) {
    const path = '/examples/' + page.slug + '/';
    routes.add(path);
    routes.add(path + '#references');
    routes.add(path + 'preview.svg');
  }
  for (const item of EXAMPLES) {
    routes.add('/app/#/mechanisms/' + item.id);
    for (const step of item.definition.steps) {
      routes.add('/app/#/playground/example/' + item.id + '/' + step.id);
      routes.add('/embed/#/' + item.id + '/' + step.id);
    }
  }
  for (const [link] of links) expect(routes, link).toContain(link.slice(SITE.length));
});

it('compiles and draws both versions of the YAML exercise and the developer example', () => {
  const [first, last] = blocks('YAML-Guide.md', 'yaml');
  const mechanism = compileMechanism(parseMechanism(first));
  expect(mechanism.length).toBe(2);
  expect(exportSvg(buildSvgScene(mechanism.at('bound')))).toContain('<svg ');
  expect(compileMechanism(parseMechanism(first + last)).at('released').stepIndex).toBe(2);
  expect(blocks('Developer-Guide.md', 'js')[0]).toContain("mechanism.at('bound')");
  expect(blocks('Developer-Guide.md', 'tsx')[0]).toContain('initialStep="bound"');
});

it('keeps the first edit and export exercise aligned with the PARP1 document', () => {
  const example = EXAMPLES.find(item => item.id === 'parp1-ssb-repair');
  const source = example.source.replace('length: 12', 'length: 5');
  expect(source).not.toEqual(example.source);
  const mechanism = compileMechanism(parseMechanism(source));
  expect(mechanism.at('parylation').stepIndex).toBe(6);
  expect(mechanism.at('binding').stepIndex).toBe(4);
  expect(mechanism.at('scaffold').stepIndex).toBe(7);
});

describe('publication', () => {
  let directory;
  afterEach(() => { if (directory) rmSync(directory, { recursive: true, force: true }); });

  it('updates a starter wiki once and preserves unrelated pages and direct edits', () => {
    directory = mkdtempSync(join(tmpdir(), 'mm-wiki-'));
    const starter = readFileSync('CONTRIBUTING.md', 'utf8').match(/```markdown\n(.*?)\n```/)[1];
    writeFileSync(join(directory, 'Home.md'), starter + '\n');
    writeFileSync(join(directory, 'Notes.md'), 'personal notes');
    expect(publish(directory)).toHaveLength(pages.size);
    expect(publish(directory)).toEqual([]);
    expect(readFileSync(join(directory, 'Notes.md'), 'utf8')).toBe('personal notes');
    const page = join(directory, 'Home.md');
    writeFileSync(page, home.replace('Molecular Motion', 'Direct wiki edit'));
    expect(() => publish(directory)).toThrow(/direct wiki edits to Home.md/);
    expect(readFileSync(page, 'utf8')).toContain('Direct wiki edit');
  });

  it('checks collisions before writing and refuses symbolic links', () => {
    directory = mkdtempSync(join(tmpdir(), 'mm-wiki-'));
    symlinkSync('Home.md', join(directory, '_Sidebar.md'));
    expect(() => publish(directory)).toThrow(/regular file/);
    expect(readdirSync(directory)).toEqual(['_Sidebar.md']);
  });

  it('only publishes changes from main and allows manual retries', () => {
    const workflow = parse(readFileSync('.github/workflows/wiki.yml', 'utf8'));
    expect(workflow.on.push.branches).toEqual(['main']);
    expect(workflow.on).toHaveProperty('workflow_dispatch');
    expect(workflow.on).not.toHaveProperty('pull_request');
    expect(workflow.jobs.publish.if).toContain("github.ref == 'refs/heads/main'");
  });
});

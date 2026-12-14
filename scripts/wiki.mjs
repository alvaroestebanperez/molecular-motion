// Markdown in docs/wiki must work both on GitHub's code tab and in its separate wiki repository.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root, 'docs/wiki');
const repository = 'alvaroestebanperez/molecular-motion';
const github = 'https://github.com/' + repository;
const digest = text => createHash('sha256').update(text).digest('hex');
const marked = (name, body) => body + '\n<!-- Published from docs/wiki/' + name + ' ' + digest(body) + ' -->\n';

// Convert relative Markdown links to their public destinations. Leave code samples alone.
export function renderPages() {
  const pages = new Map();
  for (const name of readdirSync(source).filter(name => name.endsWith('.md'))) {
    const markdown = readFileSync(join(source, name), 'utf8');
    const text = markdown.replace(/```[\s\S]*?```|(!?\[[^\[\]\n]*\]\()([^\s)]+)\)/g, (match, label, href) => {
      if (!label || href.startsWith('https://') || href.startsWith('#')) return match;
      const [path, anchor = ''] = href.split('#');
      const target = resolve(source, path);
      const file = relative(root, target).split(sep).join('/');
      if (file.startsWith('../') || !statSync(target, { throwIfNoEntry: false })) {
        throw new Error(name + ' links to missing file ' + href);
      }
      let url;
      if (label.startsWith('!')) url = 'https://raw.githubusercontent.com/' + repository + '/main/' + file;
      else if (file.startsWith('docs/wiki/') && file.endsWith('.md')) url = github + '/wiki/' + file.slice('docs/wiki/'.length, -3);
      else url = github + (statSync(target).isDirectory() ? '/tree/main/' : '/blob/main/') + file;
      return label + url + (anchor ? '#' + anchor : '') + ')';
    });
    pages.set(name, marked(name, text));
  }
  return pages;
}

// Refuse to overwrite a manually created page or an edit made directly on the wiki.
export function publish(directory, pages = renderPages()) {
  const changed = [];
  for (const [name, content] of pages) {
    const path = join(directory, name);
    const existing = lstatSync(path, { throwIfNoEntry: false });
    if (existing) {
      if (!existing.isFile()) throw new Error('Expected a regular file at ' + path);
      const previous = readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
      if (previous === content) continue;
      const body = previous.slice(0, previous.lastIndexOf('\n<!-- Published from docs/wiki/'));
      const generated = previous === marked(name, body);
      const firstPage = name === 'Home.md' && previous.trim() === 'Welcome to the Molecular Motion wiki! [Explore the gallery](https://molecular-motion.alvaroesteban.dev/examples/).';
      if (!generated && !firstPage) throw new Error('Review direct wiki edits to ' + name + ' before publishing.');
    }
    changed.push(name);
  }
  for (const name of changed) writeFileSync(join(directory, name), pages.get(name));
  return changed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pages = renderPages();
  const directory = process.argv[2];
  if (directory) console.log('Updated wiki files', publish(directory, pages));
  else console.log('Validated wiki files', [...pages.keys()]);
}

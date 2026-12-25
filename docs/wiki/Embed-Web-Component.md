# Embed a figure with one HTML tag

`<molecular-motion>` plays a mechanism inside your own page. It needs no React, no build step and no iframe, and it takes the light or dark theme of the page. If you cannot add a script to your site, use an [iframe](Export-and-Share.md#put-an-interactive-player-on-a-website) instead.

> The package is not on npm yet, so the CDN address below will only work after the next release. Until then, clone the repository, run `npm ci` and `npm run build`, and copy `packages/element/dist/molecular-motion.js` to your site. Use its path where the examples have the CDN address.

## In an HTML page

Load the script once per page, then use the tag as often as you like.

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@molecular-motion/element/dist/molecular-motion.js"></script>

<molecular-motion step="bound">
  <script type="text/yaml">
    schemaVersion: 7
    mechanism: { id: binding, name: A protein binds DNA }
    actors:
      - id: dna
        type: dna
        nucleic: { length: 40 }
        sites: [{ id: site, type: binding, at: 20 }]
      - { id: protein, type: protein, label: Protein }
    steps:
      - { id: free, title: Free protein, actions: [{ type: show, actor: protein }] }
      - { id: bound, title: Bound protein, actions: [{ type: bind, actor: protein, target: dna.site }] }
  </script>
</molecular-motion>
```

You should see the protein on the DNA, at step 2 of 2. If the YAML has a mistake, the message appears in place of the figure.

To keep the mechanism in its own file, put it on your site and give its address:

```html
<molecular-motion src="/mechanisms/dna-repair.yaml"></molecular-motion>
```

The options (`step`, `theme`, `controls`, `autoplay`, `loop`, `step-duration`) and the colours you can change are in the [package README](../../packages/element/README.md#attributes).

## In a static site

Load the script as shown for your generator. Then write the tag with `src` in any page. **In Markdown, always use `src`**: many processors take a `<script>` out of the tag around it, or stop at the first blank line.

| Generator | Load the script | Where the YAML file goes |
| --- | --- | --- |
| Astro | `<script>import '@molecular-motion/element/define'</script>` in the layout | `public/` |
| Docusaurus | `scripts: [{ src: '…/molecular-motion.js', type: 'module' }]` in `docusaurus.config.js` | `static/` |
| MkDocs 1.5+ | `extra_javascript` in `mkdocs.yml`, below | `docs/` |
| Hugo | The `<script type="module">` tag in the base template | `static/` |

If the site is not at the root of its domain, include the base path: `src="/my-project/mechanisms/dna-repair.yaml"`.

### MkDocs

```yml
extra_javascript:
  - path: https://cdn.jsdelivr.net/npm/@molecular-motion/element/dist/molecular-motion.js
    type: module
```

Material for MkDocs does not mark its dark mode with `data-theme`, so `theme="auto"` follows the reader's system there. If your site has only one theme, set `theme="light"` or `theme="dark"`.

### Hugo

Hugo leaves raw HTML out of Markdown pages. Instead of allowing it for the whole site, save this shortcode as `layouts/shortcodes/molecular-motion.html`:

```html
<molecular-motion src="{{ .Get "src" | relURL }}" {{ with .Get "step" }}step="{{ . }}"{{ end }}></molecular-motion>
```

Then write `{{< molecular-motion src="mechanisms/dna-repair.yaml" step="recognition" >}}` in a page.

## In MediaWiki

Wikitext does not accept custom tags, but it accepts a `div` with data attributes. An interface administrator adds this to `MediaWiki:Common.js`, which turns each such `div` into a figure:

```js
mw.hook('wikipage.content').add(function ($content) {
  $content.find('div.molecular-motion').each(function () {
    var figure = document.createElement('molecular-motion');
    figure.setAttribute('src', this.dataset.src);
    if (this.dataset.step) figure.setAttribute('step', this.dataset.step);
    this.replaceChildren(figure);
  });
});
var script = document.createElement('script');
script.type = 'module';
script.src = 'https://cdn.jsdelivr.net/npm/@molecular-motion/element/dist/molecular-motion.js';
document.head.append(script);
```

Editors can then keep the YAML in a wiki page of its own and show it from any other:

```html
<div class="molecular-motion" data-src="/w/index.php?title=DNA_repair_mechanism&action=raw" data-step="recognition"></div>
```

Adjust `/w/index.php` to the script path of your wiki. Hosted wikis often restrict site scripts; if yours does, link to the [gallery](https://molecular-motion.alvaroesteban.dev/examples/) or upload an [exported SVG](Export-and-Share.md).

## If nothing appears

- **The YAML shows as plain text, or there is an empty gap.** The script did not load. Check its address, `type="module"`, and the site's Content Security Policy, which must also allow inline styles.
- **“The mechanism could not be loaded”.** Open the `src` address in the browser. If it is on another domain, that server must send CORS headers.
- **“The mechanism is not valid”.** Paste the YAML in the [playground](https://molecular-motion.alvaroesteban.dev/app/#/playground) and fix the paths the message names.

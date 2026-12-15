import { SHIKI_LANGS } from '../languages.js';
import { readdirSync, readFileSync, copyFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/examples', { recursive: true });
mkdirSync('dist/vendor', { recursive: true });
for (const file of ['index.html', 'styles.css', 'logo_focus.png', 'logo_depth.png',
  'favicon.png', 'store-link.js', 'paste-preview.js', 'i18n.js', 'examples/transformer.md']) {
  cpSync(file, 'dist/' + file, { recursive: true });
}
const vendors = {
  'marked.min.js': 'marked/marked.min.js',
  'purify.min.js': 'dompurify/dist/purify.min.js',
  'lucide.min.js': 'lucide/dist/umd/lucide.min.js',
  'mermaid.min.js': 'mermaid/dist/mermaid.min.js'
};
for (const [name, source] of Object.entries(vendors)) {
  copyFileSync('node_modules/' + source, 'dist/vendor/' + name);
}
for (const name of ['fonts', 'katex.min.css', 'katex.min.js']) {
  cpSync('node_modules/katex/dist/' + name, 'dist/vendor/katex/' + name, { recursive: true });
}
await build({
  entryPoints: ['app.js'], format: 'esm', bundle: true, outfile: 'dist/app.js',
  external: ['./paste-preview.js', './vendor/*', './i18n.js']
});
await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import { createHighlighterCore } from 'shiki/core';
    import { createOnigurumaEngine } from 'shiki/engine/oniguruma';
    export const createHighlighter = () => createHighlighterCore({
      engine: createOnigurumaEngine(import('shiki/wasm')),
      themes: [import('@shikijs/themes/github-light'), import('@shikijs/themes/github-dark')],
      langs: [${SHIKI_LANGS.filter(x => x !== 'plaintext')
        .map(x => "import('@shikijs/langs/" + x + "')").join(',')}]
    });
  ` },
  bundle: true, format: 'esm', minify: true, outfile: 'dist/vendor/shiki.bundle.mjs'
});
writeFileSync('dist/reader.html', '<!doctype html><meta charset="utf-8"><script src="redirect.js"></script>');
writeFileSync('dist/redirect.js', "location.replace('./' + location.search + location.hash);");

for (const name of ['LICENSE', 'NOTICE.md']) copyFileSync(name, 'dist/' + name);
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const notices = [];
for (const [dir, meta] of Object.entries(lock.packages)) {
  if (!dir || meta.optional || dir.includes('playwright-core') || dir === 'node_modules/esbuild') continue;
  const files = readdirSync(dir).filter(file => /^(license|notice|copying)([.-]|$)/i.test(file));
  notices.push(dir.split('node_modules/').pop() + ' ' + meta.version + '\n' +
    files.map(file => readFileSync(dir + '/' + file, 'utf8')).join('\n'));
}
writeFileSync('dist/vendor/NOTICES.txt', notices.join('\n\n'));
await import('./pages.mjs');

import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const file = resolve('dist', '.' + (path.endsWith('/') ? path + 'index.html' : path));
  try {
    assert.ok(file.startsWith(resolve('dist') + sep));
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain' });
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ locale: 'en-US' });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('**/*', route => {
    if (route.request().url().startsWith(base + '/')) return route.continue();
    errors.push(route.request().url());
    return route.abort();
  });
  try {
    await page.goto(base + '/reader.html?lang=zh');
    await page.getByText('阅读示例').click();
    for (const css of ['.markdown-body table', '.mermaid-canvas svg', '.katex', '.code-block code .line']) {
      console.log("Checking", css); await page.waitForSelector(css);
    }
    console.log('PASS sample, compatibility URL, table, diagram, equation, syntax highlighting');
    if (process.env.PREVIEW) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({path: 'examples/reader-zh.png'});
    }
    await page.click('#theme-toggle');
    await page.waitForSelector('body.depth');
    const picker = page.waitForEvent('filechooser');
    await page.click('#open-single');
    await (await picker).setFiles({ name: 'notes.md', mimeType: 'text/markdown',
      buffer: Buffer.from('# My notes\n\n![remote](https://example.invalid/image.png)') });
    await page.getByRole('heading', { name: 'My notes' }).waitFor();
    await page.waitForSelector('.markdown-image', { state: 'attached' });
    assert.equal(await page.getAttribute('.markdown-image', 'src'), null);
    console.log('PASS theme, file picker and remote image suppression');
    await page.goto(base + '/?lang=en');
    await page.setInputFiles('#folder-input', resolve('examples'));
    await page.getByText('transformer', { exact: true }).click();
    await page.waitForSelector('.markdown-body h1');
    if (process.env.PREVIEW) {
      await page.waitForSelector('.mermaid-canvas svg');
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({path: 'examples/reader-en.png'});
      await page.setViewportSize({width: 795, height: 850});
      for (const name of ['focus', 'depth', 'paper']) {
        if (name !== 'focus') await page.click('#theme-toggle');
        await page.waitForSelector('.mermaid-canvas svg');
        const {x, y, width} = await page.locator('.markdown-body').boundingBox();
        await page.screenshot({path: 'media/' + name + '.png', clip: {x: x - 14, y: y - 12, width: width + 28, height: (await page.locator('.markdown-body h2').first().boundingBox()).y - y}});
      }
    }
    console.log('PASS folder fallback and document navigation');
  } finally {
    if (errors.length) console.error(errors);
  }
  await page.setViewportSize({width:375,height:812});
  const codes = ['zh','zh-Hant','en','ja','ko','de','es','fr','it','pt','ru','nl','pl','tr','id','vi'];
  for (const code of codes) {
    const html = await readFile('dist/'+code+'/index.html','utf8');
    assert.ok(html.includes('data-locale="'+code+'"') && !html.includes('undefined'));
    assert.equal(html.match(/hreflang=/g).length,17);
    await page.goto(base+'/'+code+'/');
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://flowreadmd.com/reader/'+code+'/');
    assert.equal(JSON.parse(await page.textContent('[type="application/ld+json"]')).inLanguage,code);
    assert.equal(await page.inputValue('.lang-switch'),code);
    assert.equal(await page.locator('.lang-switch option').count(),16);
    assert.ok((await page.getAttribute('[data-paste]','href')).includes('/paste/'+code+'/'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),code);
    assert.ok((await page.title()).includes('Markdown'),code);
  }
  await page.setViewportSize({width:1200,height:800});
  await page.goto(base+'/zh/?demo=transformer');
  await page.waitForSelector('.mermaid-canvas svg');
  await page.waitForSelector('.katex');
  await page.click('#theme-toggle');
  console.log('PASS 16 reader locales and Paste links');
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.close();
}

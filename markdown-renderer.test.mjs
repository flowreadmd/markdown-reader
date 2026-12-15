import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const markedModule = require('marked');
globalThis.window = { marked: markedModule.marked ?? markedModule };

const { createMarkdownRenderer } = await import('./markdown-renderer.js');

function render(source) {
  return createMarkdownRenderer().renderMarkdown(source);
}

const DEMO = ':::video{src="a.mp4"}\n图注\n:::';

test('``` 围栏里的视频块演示：原样留在代码块里，不许变成真视频', () => {
  const html = render('```markdown\n' + DEMO + '\n```\n');
  assert.match(html, /<pre[^>]*><code/, '应当是代码块（pre 上可能带 data-md-source）');
  assert.ok(html.includes(':::video'), '演示原文必须还在');
  assert.ok(!html.includes('video-figure'), '不许渲染成视频 figure');
  assert.ok(!html.includes('video-holder'), '不许产出视频占位');
});

test('~~~ 围栏同样护住演示', () => {
  const html = render('~~~md\n' + DEMO + '\n~~~\n');
  assert.ok(html.includes(':::video'));
  assert.ok(!html.includes('video-figure'));
});

test('围栏没闭合：后面的演示仍算围栏内', () => {
  const html = render('```js\n' + DEMO + '\n');
  assert.ok(html.includes(':::video'));
  assert.ok(!html.includes('video-figure'));
});

test('围栏外的真视频块：照常出 figure 与占位', () => {
  const html = render(DEMO + '\n');
  assert.ok(html.includes('class="video-figure"'), '应渲染成 figure');
  assert.ok(html.includes('data-video-src="a.mp4"'), '本地路径给占位');
  assert.ok(html.includes('<figcaption>图注</figcaption>'), '图注保留');
});

test('混合：围栏里的演示与围栏外的真块各归各位', () => {
  const html = render('```markdown\n' + DEMO + '\n```\n\n' + DEMO + '\n');
  assert.ok(html.includes(':::video'), '演示原文还在');
  assert.equal((html.match(/class="video-figure"/g) || []).length, 1, '只有一个真视频');
});

test('块体里的 ``` 不当围栏（与 App 一致：块内不做围栏跟踪）', () => {
  const html = render(':::video{src="a.mp4"}\n说明\n```\ndemo\n```\n:::\n');
  assert.ok(html.includes('class="video-figure"'), '整块仍是一个视频');
  assert.ok(html.includes('demo'), '块体内容进图注');
  assert.ok(!/<pre[^>]*><code/.test(html), '块体不该被当代码块');
});

test('未闭合的 :::video 吃到文末仍成块（与 App 一致）', () => {
  const html = render(':::video{src="a.mp4"}\n图注\n');
  assert.ok(html.includes('class="video-figure"'), '未闭合也要成块');
  assert.ok(html.includes('data-video-src="a.mp4"'));
});

test('声明行缩进 ≤3 空格认，4 空格是代码块', () => {
  for (const indent of ['', ' ', '  ', '   ']) {
    const html = render(indent + ':::video{src="a.mp4"}\n' + indent + '图注\n' + indent + ':::\n');
    assert.ok(html.includes('class="video-figure"'), `缩进 ${indent.length} 应成块`);
  }
  const html = render('    :::video{src="a.mp4"}\n    图注\n    :::\n');
  assert.ok(!html.includes('video-figure'), '4 空格是代码块，不成视频');
  assert.ok(html.includes(':::video'), '原文留在代码块里');
});

test('属性值里含 {} 也能取到 src（贪婪匹配，与 App 一致）', () => {
  const html = render(':::video{src="a.mp4" note="x{y}"}\n图注\n:::\n');
  assert.ok(html.includes('data-video-src="a.mp4"'), 'src 不该被 {} 截断');
});

test('外链与无 src 的降级不变', () => {
  const remote = render(':::video{src="https://x.test/a.mp4"}\n:::\n');
  assert.ok(remote.includes('class="video-remote"'), '外链给跳转，不在页面里加载');
  const none = render(':::video\n图注\n:::\n');
  assert.ok(none.includes('class="video-fallback"'), '无 src 给降级文案');
});
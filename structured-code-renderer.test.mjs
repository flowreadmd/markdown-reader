import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatReadingSource } from './structured-code-renderer.js';

const JSON_LANGS = ['json', 'json5', 'jsonc'];

test('合法 JSON：照常美化，且语义不变', () => {
  const source = '{"a":1,"b":[true,null,{"c":"x"}]}';
  for (const lang of JSON_LANGS) {
    const out = formatReadingSource(source, lang);
    assert.notEqual(out, source, `${lang} 应当美化`);
    assert.deepEqual(JSON.parse(out), JSON.parse(source), `${lang} 美化不能改语义`);
    assert.match(out, /\n {2}"a": 1/, '两空格缩进');
  }
});

test('合法数组与顶层标量：照常美化', () => {
  assert.deepEqual(JSON.parse(formatReadingSource('[1,2,3]', 'json')), [1, 2, 3]);
  assert.equal(formatReadingSource('  "hi"  ', 'json').trim(), '"hi"');
});

test('尾巴上有垃圾：原样返回（这道闸被删掉过）', () => {
  // 解析器能认完前半截对象，剩下的 `oops` 没人管 —— 旧实现会把前半截美化输出，
  // 把「这段 JSON 是坏的」这个事实抹掉。
  const cases = [
    '{"a":1} oops',
    '{"a":1}}',
    '[1,2] trailing',
    '{"a":1}{"b":2}',
  ];
  for (const source of cases) {
    assert.equal(formatReadingSource(source, 'json'), source, `应原样返回：${source}`);
  }
});

test('截断 / 未闭合：原样返回', () => {
  const cases = [
    '{"a":1',
    '{"a":',
    '{"a": "unclosed',
    '[1,2',
    '{"a":{"b":1}',
    '{',
  ];
  for (const source of cases) {
    assert.equal(formatReadingSource(source, 'json'), source, `应原样返回：${source}`);
  }
});

test('结构不成立：原样返回', () => {
  const cases = ['{oops}', '{"a" 1}', '{,}', '[1,,2]'];
  for (const source of cases) {
    assert.equal(formatReadingSource(source, 'json'), source, `应原样返回：${source}`);
  }
});

test('JSON5/JSONC 的宽松处照收（与 Dart 侧一致）', () => {
  // 注释不算「没吃完」：meaningful 里本来就滤掉了 comment，闸不该拦它
  const withComment = '{"a":1}\n// 注释尾巴';
  const out = formatReadingSource(withComment, 'jsonc');
  assert.match(out, /\n {2}"a": 1/, '对象照常美化');
  assert.ok(out.includes('// 注释尾巴'), '注释保留');
  // 不带引号的键（含数字键）是 word，两侧都当合法键
  assert.match(formatReadingSource('{1:2}', 'json5'), /\n {2}1: 2/);
});

test('非 JSON 语言不碰，空串安全', () => {
  assert.equal(formatReadingSource('let a=1', 'js'), 'let a=1');
  assert.equal(formatReadingSource('{"a":1} oops', 'dart'), '{"a":1} oops');
  assert.equal(formatReadingSource('', 'json'), '');
  assert.equal(formatReadingSource(null, 'json'), '');
});
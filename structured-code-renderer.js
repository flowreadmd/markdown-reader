const JSON_LANGUAGES = new Set(['json', 'json5', 'jsonc']);

export function displayLanguageName(language, fallback = language) {
  const value = String(language || '').toLowerCase();
  if (!value) return fallback || '';
  if (value === 'objective-c++' || value === 'objective-cpp' ||
      value === 'objc++' || value === 'objcpp' || value === 'mm') {
    return 'Objective-C';
  }
  if (JSON_LANGUAGES.has(value)) return 'JSON';
  if (value === 'javascript' || value === 'js') return 'JavaScript';
  if (value === 'typescript' || value === 'ts') return 'TypeScript';
  if (value === 'bash' || value === 'sh' || value === 'zsh' || value === 'shell') {
    return 'Shell';
  }
  return fallback || language;
}

export function formatReadingSource(source, language) {
  const raw = String(source ?? '');
  const value = String(language || '').toLowerCase();
  if (!JSON_LANGUAGES.has(value)) return raw;
  return formatJsonLike(raw);
}

const TREE_BRANCH = /^[ \t│]*[├└][ \t]*─+[ \t]*/;
const TREE_CONNECTOR = /^[ \t│]*$/;

export function detectStructuredText(source) {
  const text = String(source || '');
  if (looksLikeTextTree(text)) return 'text-tree';
  if (looksLikeTextFlow(text)) return 'text-flow';
  if (looksLikeTextDiagram(text)) return 'text-diagram';
  return '';
}

export function renderStructuredText(source, language) {
  const raw = String(source || '');
  const kind = String(language || '').toLowerCase();
  if (kind === 'text-tree') return renderTextTree(raw);
  if (kind === 'text-flow') return renderTextFlow(raw);
  if (kind === 'text-diagram') return renderTextDiagram(raw);
  return '';
}

function renderTextTree(source) {
  return source.split('\n').map(line => {
    if (!line) return '';
    const match = TREE_BRANCH.exec(line);
    if (TREE_CONNECTOR.test(line)) return `<span class="structured-branch">${escapeHtml(line)}</span>`;
    if (!match) return escapeHtml(line);
    const prefix = line.slice(0, match[0].length);
    const rest = line.slice(match[0].length);
    const comment = /[ \t]+#/.exec(rest);
    const main = comment ? rest.slice(0, comment.index) : rest;
    const note = comment ? rest.slice(comment.index) : '';
    return `<span class="structured-branch">${escapeHtml(prefix)}</span>`
      + escapeHtml(main)
      + (note ? `<span class="structured-note">${escapeHtml(note)}</span>` : '');
  }).join('\n');
}

function renderTextFlow(source) {
  return source.split('\n').map(line => {
    const time = /^\s*\d{1,2}:\d{2}\b/.exec(line);
    const parts = [];
    let cursor = 0;
    if (time) {
      parts.push(`<span class="structured-secondary">${escapeHtml(time[0])}</span>`);
      cursor = time[0].length;
    }
    const arrows = /-->|->|→|=>/g;
    let match;
    while ((match = arrows.exec(line))) {
      if (match.index < cursor) continue;
      if (match.index > cursor) parts.push(escapeHtml(line.slice(cursor, match.index)));
      parts.push(`<span class="structured-branch">${escapeHtml(match[0])}</span>`);
      cursor = match.index + match[0].length;
    }
    if (cursor < line.length) parts.push(escapeHtml(line.slice(cursor)));
    return parts.join('');
  }).join('\n');
}

function renderTextDiagram(source) {
  const token = /[┌┐└┘├┤┬┴┼─│|━┃┏┓┗┛┣┫┳┻╋→←↑↓↔]|[+][-+=|]+[+]|[+][-=]*(?:[v^<>])[-=]*[+]|[-=]+>|<[-=]+/g;
  let output = '';
  let offset = 0;
  for (const match of source.matchAll(token)) {
    const index = match.index ?? 0;
    output += escapeHtml(source.slice(offset, index));
    output += `<span class="structured-branch">${escapeHtml(match[0])}</span>`;
    offset = index + match[0].length;
  }
  return output + escapeHtml(source.slice(offset));
}

function looksLikeTextTree(source) {
  let branches = 0;
  const lines = String(source).split('\n').filter(line => !TREE_CONNECTOR.test(line));
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const match = TREE_BRANCH.exec(line);
    if (match && line.slice(match[0].length).trim()) {
      branches++;
      continue;
    }
    const next = lines[index + 1] || '';
    const path = /^\s*(?:[\w .~-]+[/\\])+(?:[\w .~-]+)?(?:\s+#.*)?$/.test(line);
    const heading = /[\u4e00-\u9fff]/.test(line) && /[:：]\s*$/.test(line);
    if (next && TREE_BRANCH.test(next) && (index === 0 || path || heading)) continue;
    if (branches > 0 && /^\s*说明[:：]/.test(line)) continue;
    return false;
  }
  return branches >= 2;
}

function looksLikeTextFlow(source) {
  const lines = String(source).split('\n').filter(line => line.trim());
  const arrowLines = lines.filter(line => /-->|->|→|=>/.test(line)).length;
  const boxLines = lines.filter(line => {
    const value = line.trim();
    return /^[+|].*[+|]$/.test(value) || /^[┌┐└┘├┤┬┴┼─│]/.test(value);
  }).length;
  if (boxLines >= 2) return false;
  return lines.length >= 3 && arrowLines >= 2 &&
    (arrowLines >= 3 || /\b(?:开始|结束|时间线|泳道)\b/.test(source));
}

function looksLikeTextDiagram(source) {
  const lines = String(source).split('\n').filter(line => line.trim());
  const boxLines = lines.filter(line => {
    const value = line.trim();
    return /^[+|].*[+|]$/.test(value) || /^[┌┐└┘├┤┬┴┼─│]/.test(value);
  }).length;
  const sequenceLines = lines.filter(line =>
    /^\s*\|.*\|\s*$/.test(line) || /\|[-=]+[>←→]/.test(line)
  ).length;
  if (lines.length >= 4 && sequenceLines >= 3) return true;
  return lines.length >= 4 && boxLines >= 2 &&
    (/[→←↑↓]|-->|->|=>/.test(source) || lines.length >= 5);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  }[char]));
}

function formatJsonLike(source) {
  const tokens = [];
  let index = 0;
  let valid = true;

  while (index < source.length) {
    const start = index;
    const char = source[index];
    if (isSpace(char)) {
      while (index < source.length && isSpace(source[index])) index++;
      tokens.push({ text: source.slice(start, index), kind: 'space' });
      continue;
    }
    if (char === '"' || char === "'") {
      const quote = char;
      index++;
      let closed = false;
      while (index < source.length) {
        if (source[index] === '\\') {
          index += index + 1 < source.length ? 2 : 1;
        } else if (source[index] === quote) {
          index++;
          closed = true;
          break;
        } else {
          index++;
        }
      }
      if (!closed) valid = false;
      tokens.push({ text: source.slice(start, index), kind: 'string' });
      continue;
    }
    if (char === '/' && source[index + 1] === '/') {
      index += 2;
      while (index < source.length && source[index] !== '\n') index++;
      tokens.push({ text: source.slice(start, index), kind: 'comment' });
      continue;
    }
    if (char === '/' && source[index + 1] === '*') {
      index += 2;
      const end = source.indexOf('*/', index);
      if (end < 0) {
        valid = false;
        index = source.length;
      } else {
        index = end + 2;
      }
      tokens.push({ text: source.slice(start, index), kind: 'comment' });
      continue;
    }
    if ('{}[]():,'.includes(char)) {
      index++;
      tokens.push({ text: char, kind: 'punctuation' });
      continue;
    }
    index++;
    while (index < source.length &&
           !isSpace(source[index]) &&
           !'{}[]():,"\''.includes(source[index])) {
      index++;
    }
    tokens.push({ text: source.slice(start, index), kind: 'word' });
  }

  if (!valid) return source;
  const meaningful = tokens.filter(token =>
    token.kind !== 'space' && token.kind !== 'comment'
  );
  let cursor = 0;

  function parseValue(depth) {
    if (depth > 64 || cursor >= meaningful.length) return false;
    const token = meaningful[cursor++];
    if (token.text === '{' || token.text === '[') {
      const object = token.text === '{';
      const close = object ? '}' : ']';
      while (cursor < meaningful.length && meaningful[cursor].text !== close) {
        if (object) {
          const key = meaningful[cursor++];
          if (!key || !['string', 'word'].includes(key.kind)) return false;
          if (meaningful[cursor++]?.text !== ':') return false;
        }
        if (!parseValue(depth + 1)) return false;
        if (meaningful[cursor]?.text === ',') {
          cursor++;
        } else if (meaningful[cursor]?.text !== close) {
          return false;
        }
      }
      if (meaningful[cursor]?.text !== close) return false;
      cursor++;
      return true;
    }
    if (token.kind === 'string') return true;
    return token.kind === 'word' &&
      /^(?:true|false|null|[-+]?(?:\d|Infinity|NaN))/.test(token.text);
  }

  // 校验闸：解析不成立、或没吃完全部 token，就原样返回。
  // planJsonLike 只管排版、不做校验，少了这道闸就会把截断的 JSON 美化成一份
  // 看起来完整的文档（Dart 侧同名能力一直留着这道闸，见 code_reading_layout.dart）。
  if (!parseValue(0) || cursor !== meaningful.length) return source;

  const plan = planJsonLike(tokens);
  let output = '';
  let depth = 0;
  let pendingNewline = false;
  let lineHasContent = false;
  let previous = null;
  const inlineStack = [];
  const commentMarks = [];

  function write(text) {
    output += text;
    if (text.trim() !== '') lineHasContent = true;
  }

  function newline() {
    output = output.replace(/[ ]+$/, '');
    if (lineHasContent && !output.endsWith('\n')) write('\n');
    write('  '.repeat(depth));
    lineHasContent = false;
    pendingNewline = false;
  }

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.kind === 'space') continue;
    const text = token.text;
    if (token.kind === 'comment') {
      const shown = displayTokenText(token);
      if (plan.trailing.has(i)) {
        write(' ');
        commentMarks.push({
          insertAt: output.length,
          codeWidth: displayWidth(output.slice(output.lastIndexOf('\n') + 1)),
        });
        write(shown);
        pendingNewline = true;
      } else {
        if (output && !output.endsWith('\n')) newline();
        write(shown);
        if (shown.includes('\n') || text.startsWith('//')) newline();
        else pendingNewline = true;
      }
      previous = token;
      continue;
    }
    if (text === '[' || text === '{') {
      if (plan.hugChild.has(i)) {
        write(text);
        depth++;
        newline();
      } else if (plan.inlineOpen.has(i)) {
        if (needsSpace(previous, token)) write(' ');
        write(text);
        inlineStack.push(i);
      } else if (plan.hugOpen.has(i)) {
        if (needsSpace(previous, token)) write(' ');
        write(text);
      } else {
        if (needsSpace(previous, token)) write(' ');
        write(text);
        depth++;
        newline();
      }
      previous = token;
      continue;
    }
    if (text === ']' || text === '}') {
      const open = plan.pair.get(i);
      if (inlineStack.length && open !== undefined &&
          inlineStack[inlineStack.length - 1] === open) {
        inlineStack.pop();
        write(text);
        pendingNewline = true;
      } else if (text === ']' && open !== undefined && plan.hugOpen.has(open)) {
        pendingNewline = false;
        write(text);
        pendingNewline = true;
      } else {
        depth = Math.max(0, depth - 1);
        newline();
        write(text);
        pendingNewline = true;
      }
      previous = token;
      continue;
    }
    if (text === ',') {
      write(',');
      const next = nextToken(tokens, i);
      if (inlineStack.length) {
        write(' ');
      } else if (next >= 0 && plan.trailing.has(next)) {
        // 逗号后的行尾注释不换行，等注释写完再换。
      } else {
        newline();
      }
      previous = token;
      continue;
    }
    if (text === ':') { write(': '); previous = token; continue; }
    if (text === '(') {
      if (needsSpace(previous, token)) write(' ');
      write('(');
      previous = token;
      continue;
    }
    if (text === ')') {
      write(')');
      pendingNewline = false;
      previous = token;
      continue;
    }
    if (pendingNewline) newline();
    else if (needsSpace(previous, token)) write(' ');
    write(displayTokenText(token));
    previous = token;
  }

  output = output.replace(/[\n ]+$/, '');

  if (commentMarks.length) {
    let widest = 0;
    for (const mark of commentMarks) widest = Math.max(widest, mark.codeWidth);
    const target = Math.min(widest + 1, ALIGN_MAX_COLUMNS);
    for (let k = commentMarks.length - 1; k >= 0; k--) {
      const mark = commentMarks[k];
      const pad = target - mark.codeWidth;
      if (pad <= 0) continue;
      output = output.slice(0, mark.insertAt) + ' '.repeat(pad) +
        output.slice(mark.insertAt);
    }
  }

  return output;
}

const INLINE_MAX_COLUMNS = 88;
const INLINE_MAX_ELEMENTS = 8;
const ALIGN_MAX_COLUMNS = 88;

function isWideRune(r) {
  return (r >= 0x1100 && r <= 0x115F) ||
    (r >= 0x2E80 && r <= 0x303E) ||
    (r >= 0x3041 && r <= 0x33FF) ||
    (r >= 0x3400 && r <= 0x4DBF) ||
    (r >= 0x4E00 && r <= 0x9FFF) ||
    (r >= 0xA000 && r <= 0xA4CF) ||
    (r >= 0xAC00 && r <= 0xD7A3) ||
    (r >= 0xF900 && r <= 0xFAFF) ||
    (r >= 0xFE10 && r <= 0xFE6F) ||
    (r >= 0xFF00 && r <= 0xFF60) ||
    (r >= 0xFFE0 && r <= 0xFFE6) ||
    (r >= 0x20000 && r <= 0x3FFFD);
}

function displayWidth(text) {
  let width = 0;
  for (const ch of text) width += isWideRune(ch.codePointAt(0)) ? 2 : 1;
  return width;
}

function nextNonTrivia(tokens, from) {
  for (let i = from + 1; i < tokens.length; i++) {
    if (tokens[i].kind !== 'space' && tokens[i].kind !== 'comment') return i;
  }
  return -1;
}

function nextToken(tokens, from) {
  for (let i = from + 1; i < tokens.length; i++) {
    if (tokens[i].kind !== 'space') return i;
  }
  return -1;
}

function planJsonLike(tokens) {
  const pair = new Map();
  const stack = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind === 'space' || t.kind === 'comment') continue;
    if (t.text === '[' || t.text === '{') stack.push(i);
    else if (t.text === ']' || t.text === '}') {
      if (stack.length) {
        const open = stack.pop();
        pair.set(open, i);
        pair.set(i, open);
      }
    }
  }

  // 行尾注释 = 注释之前、同一行里已经有内容。用 token 流里的换行判定，
  // 和 Flutter 侧按源码行扫出来的结论一致。
  const trailing = new Set();
  let lineHasContent = false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind === 'space') {
      if (t.text.includes('\n')) lineHasContent = false;
      continue;
    }
    if (t.kind === 'comment') {
      if (lineHasContent) trailing.add(i);
      if (t.text.includes('\n')) lineHasContent = false;
      continue;
    }
    lineHasContent = true;
  }

  const inlineOpen = new Set();
  const hugOpen = new Set();
  const hugChild = new Set();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind !== 'punctuation' || t.text !== '[') continue;
    const close = pair.get(i);
    if (close === undefined) continue;
    const first = nextNonTrivia(tokens, i);
    let commentBeforeFirst = false;
    if (first >= 0) {
      for (let j = i + 1; j < first; j++) {
        if (tokens[j].kind === 'comment') { commentBeforeFirst = true; break; }
      }
    }
    if (!commentBeforeFirst && first >= 0 && first < close &&
        (tokens[first].text === '{' || tokens[first].text === '[')) {
      hugOpen.add(i);
      hugChild.add(first);
      continue;
    }
    let commas = 0;
    let width = 2;
    let scalarOnly = true;
    for (let j = i + 1; j < close; j++) {
      const u = tokens[j];
      if (u.kind === 'space') continue;
      if (u.kind === 'comment' || '[]{}'.includes(u.text)) {
        scalarOnly = false;
        break;
      }
      width += displayWidth(u.text);
      if (u.text === ',') commas++;
    }
    if (!scalarOnly) continue;
    width += commas * 2;
    const elements = width === 2 && commas === 0 ? 0 : commas + 1;
    if (elements <= INLINE_MAX_ELEMENTS && width <= INLINE_MAX_COLUMNS) {
      inlineOpen.add(i);
    }
  }
  return { pair, inlineOpen, hugOpen, hugChild, trailing };
}

function needsSpace(previous, current) {
  if (!previous) return false;
  const previousWord = previous.kind === 'word' || previous.kind === 'string';
  const currentWord = current.kind === 'word' || current.kind === 'string';
  return previousWord && currentWord;
}

function displayTokenText(token) {
  if (token.kind !== 'string') return token.text;
  return token.text
    .replaceAll('\\n', '\n')
    .replaceAll('\\r', '\r')
    .replaceAll('\\t', '\t');
}

function isSpace(value) {
  return value === ' ' || value === '\t' || value === '\n' || value === '\r';
}

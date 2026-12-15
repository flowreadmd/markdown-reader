import { openLightbox } from './lightbox.js';
import { t } from './i18n.js';

// Self-contained mermaid 11.17.2 IIFE build (0 dynamic imports, no external
// deps) hosted as a single CDN file. Loaded via a classic <script> tag — far
// fewer round trips than the esm.sh ESM build (whole dep graph + ~40 lazy
// diagram-type imports), which was painfully slow on high-latency links.
const MERMAID_SRC = './vendor/mermaid.min.js';

export function installMermaidInteractions({ reader, refreshIcons }) {
  let mermaidPromise;


  // 'neutral' is grayscale — that's why diagrams looked colorless. Use a
  // colored built-in theme, and switch to mermaid's dark theme under Depth so
  // it stays readable on the dark background.
  function mermaidTheme() {
    return document.body.classList.contains('depth') ? 'dark' : 'default';
  }

  async function renderAll() {
    const blocks = [...reader.querySelectorAll('.mermaid-block')];
    if (!blocks.length) return;
    let mermaid;
    try {
      mermaid = await getMermaid();
    } catch (_) {
      blocks.forEach(block => showFallback(block, t('mermaidLoadFailed')));
      return;
    }
    // Re-init per render so a theme switch re-colors the diagrams.
    mermaid.initialize({ startOnLoad: false, theme: mermaidTheme(), suppressErrorRendering: true });
    for (const block of blocks) {
      const canvas = block.querySelector('.mermaid-canvas');
      const source = decodeMermaidSource(block.dataset.mermaidSource || '');
      const id = `mermaid-${Math.random().toString(36).slice(2, 10)}`;
      canvas.textContent = t('mermaidRendering');
      canvas.classList.add('mermaid-loading');
      try {
        await renderSource(mermaid, canvas, source, id);
      } catch (_) {
        showFallback(block, t('mermaidSyntaxError'));
      } finally {
        // mermaid leaves a temporary `d<id>` node on <body> when a render
        // errors; remove it so orphan "Syntax error" bombs don't pile up.
        [`d${id}`, `d${id}-retry`].forEach(n => document.getElementById(n)?.remove());
      }
    }
  }

  async function renderSource(mermaid, canvas, source, id) {
    // Flowchart 标签里的结构字符（`K[返回 removed[]]`）在两个引擎里都会
    // parse-error —— 桌面端 merman 报 "contains structural characters"，浏览器
    // mermaid@11 报 "Parse error on line …"。AI 生成的 markdown 极爱这么写，
    // 所以渲染前和桌面端一样给未加引号的标签补引号。纯其它图型原样返回。
    const prepared = sanitizeFlowchartLabels(source);
    try {
      const { svg } = await mermaid.render(id, prepared);
      // Some mermaid errors don't throw — render() resolves with its "Syntax
      // error" bomb SVG. Treat that as a failure so we show the clean raw-code
      // fallback instead of the scary bomb.
      if (isErrorSvg(svg)) throw new Error('mermaid returned an error diagram');
      canvas.innerHTML = svg;
      canvas.classList.remove('mermaid-loading');
      makeZoomable(canvas);
    } catch (error) {
      // block-beta's `style` statement isn't recognized by the browser
      // engine (mermaid@11) though the desktop engine accepts it. Retry
      // without style lines so the diagram shape still renders; losing
      // custom colors is preferable to a full fallback to source text.
      const stripped = stripBlockBetaStyles(prepared);
      if (stripped === prepared) throw error;
      const { svg } = await mermaid.render(`${id}-retry`, stripped);
      if (isErrorSvg(svg)) throw error;
      canvas.innerHTML = svg;
      canvas.classList.remove('mermaid-loading');
      makeZoomable(canvas);
    }
  }

  function isErrorSvg(svg) {
    return /aria-roledescription="error"/.test(svg) || /Syntax error in text/i.test(svg);
  }

  // Click a rendered diagram to open the shared zoom/pan overlay — same
  // interaction as clicking an image (desktop: showMermaidLightbox), minus
  // prev/next since diagrams aren't a navigable set.
  function makeZoomable(canvas) {
    const block = canvas.closest('.mermaid-block');
    if (!block || block.dataset.zoomable === 'true') return;
    if (!canvas.querySelector('svg')) return;
    block.dataset.zoomable = 'true';
    block.tabIndex = 0;
    block.setAttribute('role', 'button');
    block.setAttribute('aria-label', t('mermaidZoom'));
    const openIt = () => openLightbox({
      slides: [{ type: 'svg', markup: canvas.innerHTML }],
      refreshIcons
    });
    block.addEventListener('click', openIt);
    block.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openIt();
      }
    });
  }

  function stripBlockBetaStyles(source) {
    if (!/^\s*block-beta/.test(source)) return source;
    return source.replace(/^[ \t]*style\s+.+$/gm, '').replace(/\n{2,}/g, '\n');
  }

  // Mirrors the desktop `sanitizeMermaidFlowchartLabels` (Dart side). Only
  // flowchart / graph is touched, and only shape labels that are unquoted and
  // contain one of the structural chars `[ ] { } ( ) | "`. Quotes, pipes,
  // edge inline text, subgraph titles, structural lines and `%%` comments are
  // copied through byte-for-byte. Trigger chars were verified against both
  // engines: merman 0.9.2 (Mermaid 12.1) and mermaid.js 11.17.2 both reject the
  // unquoted form and both render it once quoted.
  const STRUCTURAL_LINE = /^\s*(?:subgraph|end|direction|classDef|class|style|linkStyle|click)(?:\s|$)/;
  const SHAPE_DELIMITERS = [
    ['([', '])'], ['[[', ']]'], ['[(', ')]'], ['((', '))'], ['{{', '}}'],
    ['[/', '/]'], ['[\\', '\\]'], ['[', ']'], ['(', ')'], ['{', '}'], ['>', ']']
  ];

  function flowchartKeyword(source) {
    let inFront = false;
    for (const raw of source.split('\n')) {
      const line = raw.trim();
      if (!line || line.startsWith('%%')) continue;
      if (line === '---') { inFront = !inFront; continue; }
      if (inFront) continue;
      const m = /^[A-Za-z][A-Za-z0-9-]*/.exec(line);
      return m ? m[0].toLowerCase().split('-')[0] : null;
    }
    return null;
  }

  function quoteShapeLabel(shape) {
    let label, prefix, suffix;
    for (const [open, close] of SHAPE_DELIMITERS) {
      if (!shape.startsWith(open) || !shape.endsWith(close)) continue;
      if (shape.length <= open.length + close.length) continue;
      label = shape.slice(open.length, shape.length - close.length);
      prefix = open;
      suffix = close;
      break;
    }
    if (label == null) return shape;
    const trimmed = label.trim();
    if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) return shape;
    if (!/[\[\]{}()|"]/.test(label)) return shape;
    return prefix + '"' + label.replace(/"/g, '#quot;') + '"' + suffix;
  }

  // `A -->|去[x]| B` — the pipe label is another place flowchart-v2 rejects
  // bare structural chars, even though the `|` pair itself is syntax.
  function quotePipeLabel(pipe) {
    if (pipe.length < 2 || pipe[0] !== '|' || pipe[pipe.length - 1] !== '|') return pipe;
    const label = pipe.slice(1, -1);
    const trimmed = label.trim();
    if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) return pipe;
    if (!/[\[\]{}()|"]/.test(label)) return pipe;
    return '|"' + label.replace(/"/g, '#quot;') + '"|';
  }

  // Scan one line: quoted strings, edge runs and everything else are copied
  // verbatim; `id[shape]` / `id{shape}` / `id(shape)` / `id>shape]` shapes and
  // `|...|` edge labels are handed to the quote helpers.
  function quoteLine(line) {
    let out = '';
    const n = line.length;
    const isIdChar = c => !/[\s\[\](){}|"<>&\-=.,:;]/.test(c);
    const edgeAt = i => {
      const rest = line.slice(i);
      const m = /^(?:-\.[^.\n]+\.-+[>ox]?|==[^=\n]+={2,}[>ox]?|--[^\->][^-\n]*-+[>ox]?|<?-\.-+[>ox]?|<?-{2,}[>ox]?|<?={2,}[>ox]?)/.exec(rest);
      return m ? m[0].length : 0;
    };
    const closeQuote = i => {
      const j = line.indexOf('"', i + 1);
      return j < 0 ? n : j + 1;
    };
    const closePipe = i => {
      const j = line.indexOf('|', i + 1);
      return j < 0 ? n : j + 1;
    };
    const closeShape = i => {
      if (line[i] === '>') {
        const j = line.indexOf(']', i + 1);
        return j < 0 ? n : j + 1;
      }
      let depth = 0;
      for (let j = i; j < n; j++) {
        const c = line[j];
        if (c === '"') { j = closeQuote(j) - 1; continue; }
        if (c === '[' || c === '(' || c === '{') depth++;
        else if (c === ']' || c === ')' || c === '}') {
          depth--;
          if (depth === 0) return j + 1;
        }
      }
      return n;
    };
    for (let i = 0; i < n;) {
      const c = line[i];
      if (c === '"') { const e = closeQuote(i); out += line.slice(i, e); i = e; continue; }
      if (c === '|') { const e = closePipe(i); out += quotePipeLabel(line.slice(i, e)); i = e; continue; }
      if (c === '-' || c === '=' || c === '<' || c === '.') {
        const e = edgeAt(i);
        if (e > 0) { out += line.slice(i, i + e); i += e; continue; }
      }
      if (isIdChar(c)) {
        let j = i;
        while (j < n && isIdChar(line[j])) j++;
        out += line.slice(i, j);
        if (j < n && /[\[({>]/.test(line[j])) {
          const e = closeShape(j);
          out += quoteShapeLabel(line.slice(j, e));
          i = e;
        } else {
          i = j;
        }
        continue;
      }
      out += c;
      i++;
    }
    return out;
  }

  function sanitizeFlowchartLabels(source) {
    const keyword = flowchartKeyword(source);
    if (keyword !== 'flowchart' && keyword !== 'graph') return source;
    const lines = source.split('\n');
    // Skip the frontmatter / `%%{init}%%` prefix — same as the Dart header scan.
    let header = -1;
    let inFront = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('%%')) continue;
      if (line === '---') { inFront = !inFront; continue; }
      if (inFront) continue;
      header = i;
      break;
    }
    if (header < 0) return source;
    let changed = false;
    for (let i = header + 1; i < lines.length; i++) {
      if (STRUCTURAL_LINE.test(lines[i]) || lines[i].trimLeft().startsWith('%%')) continue;
      const next = quoteLine(lines[i]);
      if (next !== lines[i]) { lines[i] = next; changed = true; }
    }
    return changed ? lines.join('\n') : source;
  }

  function showFallback(block, message) {
    const canvas = block.querySelector('.mermaid-canvas');
    const source = decodeMermaidSource(block.dataset.mermaidSource || '');
    canvas.classList.remove('mermaid-loading');
    canvas.innerHTML = '';
    const note = document.createElement('p');
    note.className = 'mermaid-fallback-note';
    note.textContent = message;
    const pre = document.createElement('pre');
    pre.textContent = source;
    canvas.appendChild(note);
    canvas.appendChild(pre);
  }

  function decodeMermaidSource(value) {
    try {
      return decodeURIComponent(escape(atob(value)));
    } catch (_) {
      return value;
    }
  }

  async function getMermaid() {
    if (!mermaidPromise) {
      mermaidPromise = loadMermaidScript();
    }
    return mermaidPromise;
  }

  function resolveMermaidGlobal() {
    const g = window.mermaid;
    if (g?.default?.render) return g.default;
    if (g?.render) return g;
    return null;
  }

  function loadMermaidScript() {
    return new Promise((resolve, reject) => {
      const existing = resolveMermaidGlobal();
      if (existing) return resolve(existing);
      const script = document.createElement('script');
      script.src = new URL(MERMAID_SRC, import.meta.url).href;
      // The global's API can attach a tick after onload fires, so poll briefly
      // instead of rejecting immediately when it isn't ready on the first check.
      script.onload = () => waitForMermaidGlobal(resolve, reject);
      script.onerror = () => reject(new Error('failed to load mermaid script'));
      document.head.appendChild(script);
    });
  }

  function waitForMermaidGlobal(resolve, reject, tries = 40) {
    const mermaid = resolveMermaidGlobal();
    if (mermaid) return resolve(mermaid);
    if (tries <= 0) return reject(new Error('mermaid global not found after load'));
    setTimeout(() => waitForMermaidGlobal(resolve, reject, tries - 1), 50);
  }

  return { renderAll };
}

import { t } from './i18n.js';
import { renderToolCall } from './tool-call-renderer.js';

// 与 App 侧 video_block_syntax.dart 逐字对齐的两条判据（单行匹配，故 \s 不跨行）
const VIDEO_OPEN = /^ {0,3}:::video(?:\s*\{(.*)\})?\s*$/;
const VIDEO_CLOSE = /^ {0,3}:::\s*$/;

export function createMarkdownRenderer() {
  let footnoteRefIndex = new Map();
  let footnoteRefSeen = new Set();
  // `:::video{…}` 块在 lexer 之前就被换成哨兵段落（CommonMark 没有视频节点），
  // 渲染到那一段时再按序号取回。与脚注哨兵（\uE000）用不同的码位，互不干扰。
  let videoBlocks = [];

  return { renderMarkdown };

  function renderMarkdown(source) {
    const { body, footnotes, footnoteIndex } = extractFootnotes(source);
    footnoteRefIndex = footnoteIndex || new Map();
    footnoteRefSeen = new Set();
    const withoutVideos = extractVideoBlocks(body);
    videoBlocks = withoutVideos.videos;
    const tokens = window.marked.lexer(withoutVideos.body, { gfm: true });
    let html = renderBlocks(tokens, { topLevel: true });
    if (footnotes.length) html += renderFootnotes(footnotes);
    return html;
  }

  // 视频块 → 哨兵段落。声明行 `:::video{src=… poster=…}`、块内是图注、`:::` 闭合。
  //
  // 逐行扫 + 围栏状态机，**不用整文正则**：正则不认 CommonMark 的代码围栏，会把
  // 文档里「教你怎么写视频块」的那段 ``` 演示也抽成真视频，代码块里只剩哨兵。
  // 判据与 App 侧对齐（core/markdown/video_block_syntax.dart）：
  //   · 声明与闭合都容许 ≤3 空格缩进（4 空格是代码块，不成视频）；
  //   · 属性贪婪匹配，值里含 `{}` 也能取到 src；
  //   · 未闭合的块吃到文末仍成块；
  //   · **块体内部不做围栏跟踪** —— 块里的 ``` 只是图注文字，不是围栏。
  function extractVideoBlocks(source) {
    const videos = [];
    const lines = String(source).split('\n');
    const out = [];
    let fence = null; // 开着的那道代码围栏：{ char, length }
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (fence) {
        // 闭合要同字符、长度不短于开启、后面只许空白
        const close = /^ {0,3}(`{3,}|~{3,})[ \t\r]*$/.exec(line);
        if (close && close[1][0] === fence.char && close[1].length >= fence.length) {
          fence = null;
        }
        out.push(line);
        continue;
      }
      const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (open) {
        // 反引号围栏的 info 串里不能再有反引号（CommonMark）
        if (!(open[1][0] === '`' && open[2].includes('`'))) {
          fence = { char: open[1][0], length: open[1].length };
        }
        out.push(line);
        continue;
      }
      const decl = VIDEO_OPEN.exec(line);
      if (!decl) {
        out.push(line);
        continue;
      }
      const body = [];
      let j = i + 1;
      for (; j < lines.length; j++) {
        if (VIDEO_CLOSE.test(lines[j])) break;
        body.push(lines[j]);
      }
      const closed = j < lines.length;
      const props = parseVideoProps(decl[1] || '');
      videos.push({
        src: (props.src || '').trim(),
        poster: (props.poster || '').trim(),
        caption: body.join('\n').replace(/\s*\n\s*/g, ' ').trim(),
        raw: lines.slice(i, closed ? j + 1 : j).join('\n'),
      });
      // 哨兵独占一段，后面补空行，免得与下一块粘成同一段落
      out.push(`\uE020VIDEO:${videos.length - 1}\uE021`, '');
      i = closed ? j : j - 1;
    }
    return { body: out.join('\n'), videos };
  }

  // 只认 `key="value"` / `key=value`（与 App 侧 `parseDilProps` 的最小交集）。
  function parseVideoProps(raw) {
    const props = {};
    const pattern = /([A-Za-z_][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s,}]+))/g;
    let match;
    while ((match = pattern.exec(raw)) !== null) {
      props[match[1]] = match[2] ?? match[3] ?? match[4] ?? '';
    }
    return props;
  }

  function extractFootnotes(source) {
    const definitions = new Map();
    const body = source.replace(/^\[\^([^\]]+)\]:[ \t]?(.*)$/gm, (match, id, text) => {
      definitions.set(id, (definitions.get(id) || '').concat(text));
      return '';
    });
    const footnotes = [];
    const used = new Map();
    // Replace refs with a sentinel that survives Markdown lexing untouched;
    // renderTextWithMath turns the sentinel into the real <sup> markup. Emitting
    // raw HTML here would be stripped by the inline-HTML sanitizer.
    const withRefs = body.replace(/\[\^([^\]]+)\]/g, (match, id) => {
      if (!definitions.has(id)) return match;
      if (!used.has(id)) {
        used.set(id, footnotes.length + 1);
        footnotes.push({ id, index: footnotes.length + 1, text: definitions.get(id) });
      }
      return `\uE000FN:${id}\uE001`;
    });
    return { body: withRefs, footnotes, footnoteIndex: used };
  }

  function renderFootnotes(footnotes) {
    const items = footnotes.map(footnote => `<li id="footnote-${escapeAttribute(footnote.id)}">
      <span class="footnote-text">${renderInline(window.marked.lexer(footnote.text, { gfm: true })[0]?.tokens || [{ type: 'text', text: footnote.text }])}</span>
      <a class="footnote-backref" href="#footnote-ref-${escapeAttribute(footnote.id)}" data-footnote-backref="${escapeAttribute(footnote.id)}" aria-label="${escapeAttribute(t('backToText'))}">↩</a>
    </li>`).join('');
    return `<section class="footnotes" aria-label="${escapeAttribute(t('footnotes'))}"><hr><ol>${items}</ol></section>`;
  }

  function renderBlocks(tokens, options = {}) {
    return tokens.map(token => {
      const html = renderBlock(token);
      if (!options.topLevel || !html) return html;
      const source = (token.raw || '').replace(/\n+$/, '');
      return withSourceAttribute(html, source);
    }).join('');
  }

  function renderBlock(token) {
    switch (token.type) {
      case 'space': return '';
      case 'heading': return `<h${token.depth}>${renderInline(token.tokens || [])}</h${token.depth}>`;
      case 'paragraph': return renderParagraph(token);
      case 'text': return renderParagraph(token);
      case 'code': return renderCodeBlock(token);
      case 'blockquote': return `<blockquote>${renderBlocks(token.tokens || [])}</blockquote>`;
      case 'list': return renderList(token);
      case 'hr': return '<hr>';
      case 'table': return renderTable(token);
      case 'html': return renderInlineHtml(token.text);
      default: return token.raw ? `<p>${escapeHtml(token.raw)}</p>` : '';
    }
  }

  function renderParagraph(token) {
    const text = token.text ?? '';
    // 相邻两个视频块之间没有空行时，lexer 会把两行哨兵并成一个段落 —— 逐行认。
    const sentinelLines = text.trim().split('\n').map(line => line.trim()).filter(Boolean);
    if (sentinelLines.length > 0
      && sentinelLines.every(line => /^\uE020VIDEO:\d+\uE021$/.test(line))) {
      return sentinelLines.map(line => {
        const video = videoBlocks[Number(/\d+/.exec(line)[0])];
        return video ? renderVideoFigure(video) : '';
      }).join('');
    }
    const wikiEmbed = /^!\[\[([^\]|]+?)(?:\|([^\]]*))?\]\]$/.exec(text.trim());
    if (wikiEmbed && isVideoPath(wikiEmbed[1])) {
      return renderVideoFigure({
        src: wikiEmbed[1].trim(),
        poster: '',
        caption: (wikiEmbed[2] || '').trim(),
        raw: text.trim(),
      });
    }
    const blockMath = /^\$\$([\s\S]+)\$\$$/.exec(text.trim());
    if (blockMath) return renderMathBlock(blockMath[1].trim());
    return `<p>${renderInline(token.tokens || [{ type: 'text', text }])}</p>`;
  }

  // 一段视频的占位。**不直接输出 `<video>`**：图片是渲染后再按文件句柄解析成 blob
  // URL 的，视频同一条路（`app.js` 的 resolveDocumentVideos）。外链不自动加载 ——
  // 与图片同口径（H5 阅读器不替用户发第三方请求），给一个在新窗口打开的链接。
  function renderVideoFigure(video) {
    const src = String(video.src || '').trim();
    const caption = String(video.caption || '').trim();
    let body;
    if (!src) {
      body = `<p class="video-fallback">${escapeHtml(t('videoUnsupportedSource'))}</p>`;
    } else if (/^https?:/i.test(src)) {
      body = `<a class="video-remote" href="${escapeAttribute(src)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('videoRemoteNotLoaded'))}</a>`;
    } else {
      body = `<div class="video-holder" data-video-src="${escapeAttribute(src)}" data-video-poster="${escapeAttribute(video.poster || '')}"></div>`;
    }
    const source = video.raw ? ` data-md-source="${escapeAttribute(video.raw)}"` : '';
    const figcaption = caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : '';
    return `<figure class="video-figure"${source}>${body}${figcaption}</figure>`;
  }

  function isVideoPath(value) {
    const path = String(value || '').split(/[?#]/)[0];
    return /\.(?:mp4|m4v|mov|mkv|webm|ogv)$/i.test(path);
  }

  function renderMathBlock(expr) {
    return `<div class="math-block" data-math-source="${encodeMathSource(expr)}" role="img" aria-label="${escapeAttribute(t('mathFormula'))}"></div>`;
  }

  function withSourceAttribute(html, source) {
    if (!source) return html;
    // 块自己带了原文（视频块是整块换成的 figure，原文不是 lexer 看到的那一行）。
    if (html.includes('data-md-source=')) return html;
    // Restore footnote/anchor sentinels to their Markdown form so cross-block
    // copy yields the original source rather than internal placeholders.
    const restored = source.replace(/\uE000FN:([^\uE001]+)\uE001/g, (_, id) => `[^${id}]`);
    const encoded = escapeAttribute(restored);
    const match = html.match(/^<(\w+)([^>]*)>/);
    if (!match) return html;
    const [full, tag, attrs] = match;
    return `<${tag}${attrs} data-md-source="${encoded}">` + html.slice(full.length);
  }

  function renderInline(tokens) {
    return tokens.map(token => {
      switch (token.type) {
        case 'text': return renderTextWithMath(token.text);
        case 'strong': return `<strong>${renderInline(token.tokens || [])}</strong>`;
        case 'em': return `<em>${renderInline(token.tokens || [])}</em>`;
        case 'del': return `<del>${renderInline(token.tokens || [])}</del>`;
        case 'codespan': return /^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/.test(token.text)
          ? renderColorChip(token.text)
          : `<code>${escapeHtml(token.text)}</code>`;
        case 'link': return renderLink(token);
        case 'image': return isVideoPath(token.href)
          ? renderVideoFigure({
              src: token.href,
              poster: '',
              caption: token.text || '',
              raw: `![${token.text || ''}](${token.href})`,
            })
          : `<figure class="markdown-image-figure"><img class="markdown-image" data-src="${escapeAttribute(token.href)}" alt="${escapeAttribute(token.text || '')}" loading="lazy"><figcaption></figcaption></figure>`;
        case 'br': return '<br>';
        case 'escape': return escapeHtml(token.text);
        case 'html': return renderInlineHtml(token.text);
        default: return escapeHtml(token.raw || token.text || '');
      }
    }).join('');
  }

  function renderTextWithMath(text) {
    const withFootnotes = String(text).replace(/\uE000FN:([^\uE001]+)\uE001/g, (match, id) => {
      const index = footnoteRefIndex.get(id);
      if (index === undefined) return match;
      // First reference of a footnote owns the return anchor id.
      const first = !footnoteRefSeen.has(id);
      footnoteRefSeen.add(id);
      const anchorId = first ? ` id="footnote-ref-${escapeAttribute(id)}"` : '';
      // Render as an inline bracketed `[n]` (link-styled), not a superscript
      // number — matching desktop, where the whole `[1]` is the tap target and
      // reads the same as the Markdown source.
      return `\uE010<a class="footnote-ref" href="#footnote-${escapeAttribute(id)}"${anchorId} data-footnote-ref="${escapeAttribute(id)}">[${index}]</a>\uE010`;
    });
    return withFootnotes.split(/(\uE010[\s\S]*?\uE010|\$[^$\n]+\$)/g).map(part => {
      if (part.startsWith('\uE010') && part.endsWith('\uE010')) {
        return part.slice(1, -1);
      }
      if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
        return `<span class="math-inline" data-math-source="${encodeMathSource(part.slice(1, -1))}" role="img" aria-label="${escapeAttribute(t('mathFormula'))}"></span>`;
      }
      return renderSpecialInline(part).replace(
        /§\s*(\d+(?:\.(?:\d+|[A-Za-z]))*)/g,
        (_, label) =>
          `<a class="section-ref" href="#section-${escapeAttribute(label)}" data-section-ref="${escapeAttribute(label)}">§${escapeHtml(label)}</a>`
      );
    }).join('');
  }

  function renderSpecialInline(value) {
    const source = String(value);
    const pattern = /(?<![0-9A-Za-z#])#([0-9a-fA-F]{8}|[0-9a-fA-F]{6})(?![0-9A-Fa-f])|(?<!\d)\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})(?!\d)|:([a-z0-9_+-]+):/gi;
    let output = '';
    let offset = 0;
    for (const match of source.matchAll(pattern)) {
      const index = match.index ?? 0;
      output += escapeHtml(source.slice(offset, index));
      const raw = match[0];
      if (raw.startsWith('#')) {
        output += renderColorChip(raw);
      } else if (/^\d{4}-/.test(raw) && isValidIsoTime(raw)) {
        output += renderTimeChip(raw);
      } else {
        const glyph = emojiGlyph(match[1]);
        output += glyph ? `<span class="emoji-shortcode" title="${escapeAttribute(raw)}">${glyph}</span>` : escapeHtml(raw);
      }
      offset = index + raw.length;
    }
    return output + escapeHtml(source.slice(offset));
  }

  function renderColorChip(raw) {
    const hex = raw.slice(1);
    const alpha = hex.length === 8 ? Number.parseInt(hex.slice(6), 16) / 255 : 1;
    const rgb = hex.slice(0, 6);
    return `<span class="inline-color-chip" title="${escapeAttribute(describeColor(raw))}"><span class="inline-color-swatch" style="background-color:#${rgb};opacity:${alpha}"></span>${escapeHtml(raw)}</span>`;
  }

  function renderTimeChip(raw) {
    const local = new Date(normalizeIsoTime(raw));
    const two = value => String(value).padStart(2, '0');
    const formatted = `${local.getFullYear()}-${two(local.getMonth() + 1)}-${two(local.getDate())} ${two(local.getHours())}:${two(local.getMinutes())}`;
    return `<span class="inline-time-chip" title="${escapeAttribute(raw)}"><span class="inline-time-icon">◷</span>${escapeHtml(formatted)}</span>`;
  }

  function isValidIsoTime(raw) {
    const date = new Date(normalizeIsoTime(raw));
    if (Number.isNaN(date.getTime())) return false;
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    return month >= 1 && month <= 12
      && day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate()
      && Number(match[4]) <= 23 && Number(match[5]) <= 59
      && Number(match[6] || 0) <= 59;
  }

  function normalizeIsoTime(raw) {
    return raw.replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  }

  function describeColor(raw) {
    const hex = raw.slice(1);
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    return hex.length === 8
      ? `rgba(${r}, ${g}, ${b}, ${(Number.parseInt(hex.slice(6), 16) / 255).toFixed(2)})`
      : `rgb(${r}, ${g}, ${b})`;
  }

  function emojiGlyph(shortcode) {
    return ({
      smile: '😄', laughing: '😆', grin: '😁', joy: '😂', wink: '😉',
      heart: '❤️', '+1': '👍', thumbsup: '👍', '-1': '👎', thumbsdown: '👎',
      fire: '🔥', rocket: '🚀', star: '⭐', sparkles: '✨', tada: '🎉',
      bulb: '💡', warning: '⚠️', white_check_mark: '✅', heavy_check_mark: '✔️',
      x: '❌', question: '❓', exclamation: '❗', bell: '🔔', book: '📖',
      memo: '📝', pencil: '✏️', pushpin: '📌', calendar: '📅', clock: '🕐',
      hourglass: '⏳', bug: '🐛', wrench: '🔧', hammer: '🔨', lock: '🔒',
      key: '🔑', mag: '🔍', zap: '⚡', boom: '💥', '100': '💯', eyes: '👀',
      thinking: '🤔', ok_hand: '👌', clap: '👏', pray: '🙏', muscle: '💪',
      coffee: '☕', sos: '🆘', recycle: '♻️', arrow_right: '➡️',
      arrow_left: '⬅️', arrow_up: '⬆️', arrow_down: '⬇️'
    })[shortcode] || '';
  }

  function renderLink(token) {
    const href = String(token.href || '');
    const markdown = isMarkdownLink(href);
    const safeHref = markdown || isSafeLink(href) ? href : '#';
    const local = markdown
      ? ` data-local-note="${escapeAttribute(href)}"`
      : '';
    const target = /^https?:\/\//i.test(safeHref)
      ? ' target="_blank" rel="noopener noreferrer"'
      : '';
    return `<a href="${escapeAttribute(safeHref)}"${local}${target}>${renderInline(token.tokens || [{ type: 'text', text: token.text }])}</a>`;
  }

  function renderList(token) {
    const ordered = token.ordered;
    const tag = ordered ? 'ol' : 'ul';
    const start = ordered && token.start && token.start !== 1
      ? ` start="${token.start}"`
      : '';
    return `<${tag}${start}>${(token.items || []).map(item => {
      const task = item.task;
      // Ordered items draw their number via the marker-cell ::before counter,
      // so they must NOT also carry a bullet dot; only unordered items get one.
      const marker = task
        ? `<span class="task-icon ${item.checked ? 'checked' : ''}" role="checkbox" aria-checked="${item.checked}">${item.checked ? '<i data-lucide="check"></i>' : ''}</span>`
        : ordered ? '' : '<span class="list-marker" aria-hidden="true"></span>';
      return `<li class="${task ? 'task-item' : ''}"><span class="marker-cell">${marker}</span><span class="list-content">${renderBlocks(item.tokens || [])}</span></li>`;
    }).join('')}</${tag}>`;
  }

  function renderTable(token) {
    const headers = token.header || [];
    const rows = token.rows || [];
    const align = token.align || [];
    const cells = (items, tag) => items.map((item, index) => {
      const side = align[index] ? ` style="text-align:${align[index]}"` : '';
      return `<${tag}${side}>${renderInline(item.tokens || [{ type: 'text', text: item.text || '' }])}</${tag}>`;
    }).join('');
    return `<div class="table-scroll"><table><thead><tr>${cells(headers, 'th')}</tr></thead><tbody>${rows.map(row => `<tr>${cells(row, 'td')}</tr>`).join('')}</tbody></table></div>`;
  }

  function renderCodeBlock(token) {
    const language = token.lang || '';
    const raw = token.text || '';
    if (language.toLowerCase() === 'mermaid') {
      return `<div class="mermaid-block" data-mermaid-source="${encodeMermaidSource(raw)}"><div class="mermaid-canvas" role="img" aria-label="${escapeAttribute(t('mermaidDiagram'))}"></div></div>`;
    }
    const toolCall = renderToolCall(raw, language);
    if (toolCall) return toolCall;
    // Emit a plain pre/code; the code-interactions module owns the full
    // chrome (language menu, action buttons, syntax highlighting). Emitting
    // the wrapper here previously collided with that module's structure and
    // silently disabled highlighting.
    // Keep bare fences bare (empty class) so code-interactions can tell a
    // bare fence (→ auto-detect) apart from an explicit `plaintext` fence
    // (→ stay uncolored, matching desktop).
    return `<pre><code class="language-${escapeAttribute(language)}" data-raw="${escapeAttribute(raw)}">${escapeHtml(raw)}</code></pre>`;
  }

  function renderInlineHtml(value) {
    return String(value || '').replace(/<[^>]*>/g, '');
  }

  function isSafeLink(href) {
    return /^(?:https?:|mailto:|tel:|#|\/|\.\/|\.\.\/)/i.test(href)
      || /^(?:[^/?#]+\/)*[^/?#]+\.(?:md|markdown)(?:#.*)?$/i.test(href);
  }

  function isMarkdownLink(href) {
    const path = String(href || '').split('#', 1)[0];
    try {
      return /\.(?:md|markdown)$/i.test(decodeURIComponent(path));
    } catch (_) {
      return /\.(?:md|markdown)$/i.test(path);
    }
  }

  function languageName(language) {
    return ({
      js: 'JavaScript', javascript: 'JavaScript', ts: 'TypeScript', typescript: 'TypeScript',
      dart: 'Dart', py: 'Python', python: 'Python', json: 'JSON', sh: 'Shell',
      bash: 'Shell', html: 'HTML', css: 'CSS', yaml: 'YAML', md: 'Markdown',
      markdown: 'Markdown', sql: 'SQL', java: 'Java', kotlin: 'Kotlin', swift: 'Swift',
      go: 'Go', rust: 'Rust', plaintext: t('plaintext')
    })[language.toLowerCase()] || language;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    }[char]));
  }

  function escapeAttribute(value) {
    return escapeHtml(value).replace(/`/g, '&#096;');
  }

  function encodeMermaidSource(value) {
    if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(value)));
    return Buffer.from(value, 'utf-8').toString('base64');
  }

  function encodeMathSource(value) {
    return encodeMermaidSource(value);
  }
}

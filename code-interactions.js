import { detectLanguage } from './code-language-detect.js';
import { t } from './i18n.js';
import {
  detectStructuredText,
  displayLanguageName as structuredLanguageName,
  formatReadingSource,
  renderStructuredText
} from './structured-code-renderer.js';

// Shiki grammar ids to preload. Broad enough to cover the language menu and
// the auto-detector's outputs; anything outside this set falls back to plaintext.
import { SHIKI_LANGS } from './languages.js';

// Fence/detector/menu language id → shiki grammar id.
const SHIKI_ALIAS = {
  js: 'javascript', ts: 'typescript', py: 'python', sh: 'bash', shell: 'bash',
  shellscript: 'bash', 'obj-c': 'objective-c', objc: 'objective-c',
  objectivec: 'objective-c', 'objective-c++': 'objective-cpp',
  'obj-c++': 'objective-cpp', objcpp: 'objective-cpp', mm: 'objective-cpp',
  'c++': 'cpp', 'c#': 'csharp', cs: 'csharp', md: 'markdown', yml: 'yaml',
  dockerfile: 'docker', text: 'plaintext', plain: 'plaintext'
};

const DISPLAY_NAMES = {
  'objective-c': 'Objective-C', 'objective-c++': 'Objective-C',
  swift: 'Swift', kotlin: 'Kotlin', java: 'Java', dart: 'Dart',
  typescript: 'TypeScript', tsx: 'TypeScript', javascript: 'JavaScript',
  jsx: 'JavaScript', html: 'HTML', css: 'CSS', scss: 'CSS',
  go: 'Go', python: 'Python', rust: 'Rust', c: 'C', cpp: 'C++',
  csharp: 'C#', php: 'PHP', lua: 'Lua', sql: 'SQL',
  json: 'JSON', yaml: 'YAML', toml: 'TOML', ini: 'INI', xml: 'XML',
  shell: 'Shell', bash: 'Shell', docker: 'Dockerfile', diff: 'Diff', plaintext: t('plaintext'),
  'text-tree': t('codeTextTree'), 'text-flow': t('codeTextFlow'),
  'text-diagram': t('codeTextDiagram')
};

// The language menu: 「自动」「纯文本」+ 五个用途组（对齐桌面端 highlightMenuLanguages）。
const MENU_GROUPS = [
  { label: t('groupStructured'), langs: ['text-tree', 'text-flow', 'text-diagram'] },
  { label: t('groupMobile'), langs: ['swift', 'objective-c', 'kotlin', 'java', 'dart'] },
  { label: t('groupWeb'), langs: ['typescript', 'javascript', 'html', 'css'] },
  { label: t('groupServer'), langs: ['go', 'python', 'rust', 'c', 'cpp', 'csharp', 'php', 'lua', 'sql'] },
  { label: t('groupConfig'), langs: ['json', 'yaml', 'toml', 'ini', 'xml'] },
  { label: t('groupCli'), langs: ['shell', 'docker', 'diff'] }
];

// Sentinel for the「自动」menu row. Must survive an HTML data-* attribute
// round-trip (a NUL byte gets rewritten to U+FFFD by the parser, breaking the
// equality check) and never collide with a real language id.
const AUTO = '__auto__';

export function installCodeInteractions({ reader, refreshIcons }) {
  let highlighterPromise;

  document.addEventListener('click', event => {
    if (!event.target.closest('.language-menu')) closeAllMenus();
  });

  return { decorateCodeBlocks, rehighlight: highlightAll };

  function decorateCodeBlocks() {
    reader.querySelectorAll('.markdown-body pre').forEach(pre => {
      const code = pre.querySelector('code');
      if (!code || pre.parentElement?.classList.contains('code-block')) return;
      const fence = code.className.match(/language-([\w+#-]+)/)?.[1] || '';
      const raw = code.dataset.raw ?? code.textContent.replace(/\n$/, '');
      code.dataset.raw = raw;
      code.dataset.fenceLanguage = fence;
      // Always try to auto-detect (except an explicit `plaintext` fence, which
      // stays uncolored). This keeps the menu's「自动（识别结果）」meaningful even
      // when a fence is present; coloring still prefers the fence below.
      const structured = fence === 'text' ? detectStructuredText(raw) : '';
      const detected = fence === 'plaintext'
        ? ''
        : (structured || (!fence ? detectLanguage(raw) : ''));
      code.dataset.autoLanguage = detected;
      const effective = detected || fence;
      code.dataset.displaySource = formatReadingSource(raw, effective);
      const wrapper = document.createElement('div');
      wrapper.className = 'code-block';
      if (pre.dataset.mdSource !== undefined) {
        wrapper.dataset.mdSource = pre.dataset.mdSource;
        delete pre.dataset.mdSource;
      }
      wrapper.innerHTML =
        '<div class="code-header">'
        + '<span class="language-menu">'
        + '<button class="code-language" type="button" aria-haspopup="listbox" aria-expanded="false">'
        + `<span class="code-language-name">${escapeHtml(displayName(effective))}</span>`
        + '</button>'
        + '<div class="language-menu-list" role="menu" hidden></div>'
        + '</span>'
        + '<span class="highlight-status" aria-live="polite">' + escapeHtml(t('highlighting')) + '</span>'
        + '<span class="code-actions">'
        + `<button class="code-action line-number-action" type="button" title="${escapeHtml(t('showLineNumbers'))}" aria-label="${escapeHtml(t('showLineNumbers'))}" aria-pressed="false"><i data-lucide="list-ordered"></i></button>`
        + `<button class="code-action copy-code-action" type="button" title="${escapeHtml(t('copyCode'))}" aria-label="${escapeHtml(t('copyCode'))}"><i data-lucide="copy"></i></button>`
        + '</span></div>';
      pre.replaceWith(wrapper);
      wrapper.appendChild(pre);
      bindCodeActions(wrapper, raw);
      bindLanguageMenu(wrapper);
    });
    refreshIcons();
    if (!reader.querySelector('.code-block')) return;
    highlightAll();
  }

  function effectiveLanguage(code) {
    if (code.dataset.overrideLanguage !== undefined) return code.dataset.overrideLanguage;
    if (code.dataset.fenceLanguage === 'text' && code.dataset.autoLanguage) {
      return code.dataset.autoLanguage;
    }
    return code.dataset.fenceLanguage || code.dataset.autoLanguage || '';
  }

  async function highlightAll() {
    const theme = document.body.classList.contains('depth') ? 'github-dark' : 'github-light';
    let highlighter;
    try {
      highlighter = await getHighlighter();
    } catch (_) {
      reader.querySelectorAll('.highlight-status').forEach(status => status.remove());
      return;
    }
    for (const wrapper of reader.querySelectorAll('.code-block')) {
      const code = wrapper.querySelector('code');
      const lang = shikiLanguage(effectiveLanguage(code));
      const raw = code.dataset.raw ?? code.textContent.replace(/\n$/, '');
      const displaySource = code.dataset.displaySource ?? raw;
      const structured = renderStructuredText(raw, effectiveLanguage(code));
      if (structured) {
        code.innerHTML = structured;
      } else if (lang === 'plaintext') {
        // Keep plain text readable and uncolored (short snippets / prose).
        code.textContent = displaySource;
      } else {
        try {
          const html = highlighter.codeToHtml(displaySource, { lang, theme });
          const template = document.createElement('template');
          template.innerHTML = html.trim();
          const highlighted = template.content.querySelector('code');
          if (highlighted) code.replaceChildren(...highlighted.childNodes);
        } catch (_) {
          code.textContent = displaySource;
        }
      }
      wrapper.querySelector('.highlight-status')?.remove();
    }
  }

  function bindLanguageMenu(wrapper) {
    const button = wrapper.querySelector('.code-language');
    const menu = wrapper.querySelector('.language-menu-list');
    const code = wrapper.querySelector('code');
    menu.innerHTML = renderMenu(code);
    button.addEventListener('click', event => {
      event.stopPropagation();
      const open = !menu.hidden;
      closeAllMenus();
      if (!open) {
        menu.innerHTML = renderMenu(code);
        menu.hidden = false;
        button.setAttribute('aria-expanded', 'true');
      }
    });
    menu.addEventListener('click', event => {
      const item = event.target.closest('[data-value]');
      if (!item) return;
      applyLanguage(wrapper, code, item.dataset.value);
      closeAllMenus();
    });
  }

  function renderMenu(code) {
    const detected = code.dataset.autoLanguage || '';
    const fence = code.dataset.fenceLanguage || '';
    const override = code.dataset.overrideLanguage; // undefined | '' | lang
    // What is actually in effect (and should show as selected): a manual
    // override wins (incl. '' = 纯文本), else the fence, else auto-detection.
    // Only a bare block with no override truly sits on 自动.
    let selKind; // 'auto' | 'plain' | 'lang'
    let selLang = '';
    if (override === undefined) {
      if (!fence) selKind = 'auto';
      else if (canonicalLanguage(fence) === 'plaintext') selKind = 'plain';
      else {
        selKind = 'lang';
        selLang = fence === 'text' && detected
          ? detected
          : canonicalLanguage(fence);
      }
    } else if (override === '') {
      selKind = 'plain';
    } else {
      selKind = 'lang';
      selLang = canonicalLanguage(override);
    }
    const autoLabel = detected ? t('autoDetected', { name: displayName(detected) }) : t('autoUnknown');
    const rows = [
      menuItem(AUTO, autoLabel, selKind === 'auto'),
      menuItem('', t('plaintext'), selKind === 'plain')
    ];
    for (const group of MENU_GROUPS) {
      rows.push(`<div class="language-group-label">${escapeHtml(group.label)}</div>`);
      for (const lang of group.langs) {
        rows.push(menuItem(lang, displayName(lang), selKind === 'lang' && selLang === lang));
      }
    }
    return rows.join('');
  }

  function menuItem(value, label, selected) {
    return `<button class="language-menu-item${selected ? ' selected' : ''}" role="menuitem" type="button" data-value="${escapeHtml(value)}">${escapeHtml(label)}</button>`;
  }

  function applyLanguage(wrapper, code, value) {
    if (value === AUTO) {
      delete code.dataset.overrideLanguage;
    } else {
      code.dataset.overrideLanguage = value;
    }
    const effective = effectiveLanguage(code);
    code.dataset.displaySource = formatReadingSource(code.dataset.raw || '', effective);
    wrapper.querySelector('.code-language-name').textContent = displayName(effective);
    highlightAll();
  }

  function closeAllMenus() {
    reader.querySelectorAll('.language-menu-list').forEach(menu => { menu.hidden = true; });
    reader.querySelectorAll('.code-language[aria-expanded="true"]').forEach(button => {
      button.setAttribute('aria-expanded', 'false');
    });
  }

  function bindCodeActions(wrapper, raw) {
    const copy = wrapper.querySelector('.copy-code-action');
    const lineNumbers = wrapper.querySelector('.line-number-action');
    if (copy && !copy.dataset.bound) {
      copy.dataset.bound = 'true';
      copy.addEventListener('click', () => copyText(raw));
    }
    if (lineNumbers && !lineNumbers.dataset.bound) {
      lineNumbers.dataset.bound = 'true';
      lineNumbers.addEventListener('click', () => toggleLineNumbers(wrapper, raw));
    }
  }

  async function getHighlighter() {
    if (!highlighterPromise) {
      highlighterPromise = import('./vendor/shiki.bundle.mjs').then(({ createHighlighter }) =>
        createHighlighter({ themes: ['github-light', 'github-dark'], langs: SHIKI_LANGS }));
    }
    return highlighterPromise;
  }

  function shikiLanguage(language) {
    if (!language) return 'plaintext';
    const id = SHIKI_ALIAS[language.toLowerCase()] || language.toLowerCase();
    return SHIKI_LANGS.includes(id) ? id : 'plaintext';
  }

  // Resolve a fence/override id into the language-menu value space so an
  // aliased fence (js/objc/bash…) highlights its matching menu row.
  function canonicalLanguage(language) {
    if (!language) return '';
    let id = SHIKI_ALIAS[language.toLowerCase()] || language.toLowerCase();
    if (id === 'bash') id = 'shell';               // menu lists Shell as `shell`
    if (id === 'objective-cpp') id = 'objective-c';
    if (id === 'tsx') id = 'typescript';
    if (id === 'jsx') id = 'javascript';
    if (id === 'scss') id = 'css';
    return id;
  }

function displayName(language) {
    if (!language) return t('plaintext');
    const key = language.toLowerCase();
    const canonical = SHIKI_ALIAS[key] || key;
    return structuredLanguageName(
      canonical,
      DISPLAY_NAMES[canonical] || DISPLAY_NAMES[key] || language
    );
  }

  async function copyText(value) {
    try {
      await navigator.clipboard.writeText(value);
    } catch (_) {
      const area = document.createElement('textarea');
      area.value = value;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
  }

  function toggleLineNumbers(wrapper, raw) {
    const pre = wrapper.querySelector('pre');
    const code = wrapper.querySelector('code');
    const button = wrapper.querySelector('.line-number-action');
    if (pre.dataset.lineNumbers === 'true') {
      pre.dataset.lineNumbers = 'false';
      pre.querySelector('.line-number-gutter')?.remove();
      button.title = t('showLineNumbers');
      button.setAttribute('aria-pressed', 'false');
      return;
    }
    const gutter = document.createElement('span');
    gutter.className = 'line-number-gutter';
    const displaySource = code.dataset.displaySource ?? raw;
    gutter.textContent = displaySource.split('\n').map((_, index) => index + 1).join('\n');
    pre.insertBefore(gutter, code);
    pre.dataset.lineNumbers = 'true';
    button.title = t('hideLineNumbers');
    button.setAttribute('aria-pressed', 'true');
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    }[char]));
  }
}

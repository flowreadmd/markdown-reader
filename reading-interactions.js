import { installFocusMode } from './focus-mode.js';
import { t } from './i18n.js';

export function installReadingInteractions({
  reader,
  findPanel,
  findInput,
  findCount,
  findPrev,
  findNext,
  findClose,
    findToggle,
    outlineToggle,
    getCurrentNode,
    onDocumentLink,
    onSectionRefMissing
}) {
  let outlineOpen = false;
  let searchMatches = [];
  let searchIndex = -1;
  let returnAnchor = null;
  let returnTimer = null;
  let currentPath = null;
  let preview = null;
  let positionTimer = null;
  let clickTimer = null;
  let lastClick = null;

  findToggle.addEventListener('click', openFind);
  findClose.addEventListener('click', closeFind);
  findPrev.addEventListener('click', () => moveSearch(-1));
  findNext.addEventListener('click', () => moveSearch(1));
  findInput.addEventListener('input', updateSearch);
  reader.addEventListener('keydown', handleReaderKeydown);
  // Cmd/Ctrl+F must open the panel regardless of what's focused, so it lives on
  // document (the reader-scoped handler only fires when the reader has focus).
  document.addEventListener('keydown', handleGlobalKeys);
  document.addEventListener('click', handleLocalNoteClick, true);
  reader.addEventListener('click', handleToolCallClick);
  reader.addEventListener('click', handleSelectionClick);
  reader.addEventListener('dblclick', handleSelectionDoubleClick);
  reader.addEventListener('scroll', scheduleSavePosition, { passive: true });
  window.addEventListener('pagehide', savePosition);

  const focusMode = installFocusMode({ reader, findPanel, closeFind });

  outlineToggle.addEventListener('click', () => {
    outlineOpen = !outlineOpen;
    document.body.classList.toggle('outline-open', outlineOpen);
    outlineToggle.setAttribute('aria-expanded', String(outlineOpen));
    outlineToggle.title = outlineOpen ? t('closeOutline') : t('openOutline');
    const outline = reader.querySelector('.outline-panel');
    if (outline) outline.hidden = !outlineOpen;
  });

  return {
    prepareDocument,
    setupHeadingNavigation,
    resetSearch,
    setupFootnotes,
    setupBacklinks,
    clearDocumentReturn,
    showDocumentReturn
  };

  function prepareDocument() {
    if (currentPath) savePosition();
    findPanel.remove();
    reader.innerHTML = '<article class="document"><div class="markdown-body"></div></article>';
    // Insert as the FIRST child so `position: sticky; top` pins it to the top
    // of the reading area. Appended last, its flow position is at the bottom of
    // the content, so it never sticks and drifts to the bottom-right corner.
    reader.insertBefore(findPanel, reader.firstChild);
    hideReturnButton();
    clearDocumentReturn();
    focusMode.reset();
  }

  function setupHeadingNavigation(node) {
    currentPath = node?.path || null;
    const body = reader.querySelector('.markdown-body');
    const headings = [...body.querySelectorAll('h1, h2, h3')];
    outlineToggle.disabled = headings.length === 0;

    const outline = document.createElement('aside');
    outline.className = 'outline-panel';
    outline.setAttribute('aria-label', t('articleOutline'));
    outline.innerHTML = `<div class="outline-title">${t('outline')}</div><nav></nav>`;
    const nav = outline.querySelector('nav');
    headings.forEach((heading, index) => {
      const id = `heading-${index}-${slugify(heading.textContent)}`;
      heading.id = id;
      const section = heading.textContent.match(
        /^\s*(\d+(?:\.(?:\d+|[A-Za-z]))*)\b/
      );
      if (section) heading.dataset.sectionLabel = section[1];
      heading.dataset.headingSlug = slugify(heading.textContent);
      const link = document.createElement('a');
      link.href = `#${id}`;
      link.className = `outline-level-${heading.tagName.slice(1)}`;
      link.textContent = heading.textContent;
      link.title = heading.textContent;
      link.addEventListener('click', event => {
        event.preventDefault();
        heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
        heading.classList.remove('heading-pulse');
        requestAnimationFrame(() => heading.classList.add('heading-pulse'));
      });
      nav.appendChild(link);
    });
    restorePosition();
    if (headings.length) {
      reader.appendChild(outline);
      outline.hidden = !outlineOpen;
    }
  }

  function setupFootnotes() {
    const body = reader.querySelector('.markdown-body');
    if (!body) return;
    body.querySelectorAll('a[data-footnote-ref]').forEach(link => {
      link.addEventListener('click', event => {
        event.preventDefault();
        jumpTo(document.getElementById(`footnote-${link.dataset.footnoteRef}`), { origin: link });
      });
    });
    body.querySelectorAll('a[data-footnote-backref]').forEach(link => {
      link.addEventListener('click', event => {
        event.preventDefault();
        jumpTo(document.getElementById(`footnote-ref-${link.dataset.footnoteBackref}`), { origin: link });
      });
    });
    body.querySelectorAll('a[href^="#"]').forEach(link => {
      if (link.dataset.footnoteRef || link.dataset.footnoteBackref) return;
      const id = link.getAttribute('href').slice(1);
      if (!id) return;
      link.addEventListener('click', event => {
        const target = document.getElementById(id);
        if (!target) return;
        event.preventDefault();
        jumpTo(target, { origin: link });
      });
    });
    body.querySelectorAll('a[href]').forEach(link => {
      const href = link.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href)) {
        link.addEventListener('click', event => {
          event.preventDefault();
          showLinkPreview(link, href);
        });
      }
    });
    body.querySelectorAll('[data-section-ref]').forEach(link => {
      link.addEventListener('click', event => {
        event.preventDefault();
        const label = link.dataset.sectionRef;
        const target = body.querySelector(`[data-section-label="${CSS.escape(label)}"]`);
        if (!target) {
          onSectionRefMissing?.(label);
          return;
        }
        jumpTo(target, { origin: link });
      });
    });
  }

  async function handleLocalNoteClick(event) {
    const link = event.target.closest('a[data-local-note], a[href]');
    if (!link || !onDocumentLink) return;
    const href = link.dataset.localNote || link.getAttribute('href') || '';
    if (!/^(?:[^/?#]+\/)*[^/?#]+\.(?:md|markdown)(?:#.*)?$/i.test(href)
      && !/^(?:\.\/|\.\.\/).+\.(?:md|markdown)(?:#.*)?$/i.test(href)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    await onDocumentLink(href, getCurrentNode?.());
  }

  async function handleToolCallClick(event) {
    const rawToggle = event.target.closest('.tool-call-raw-toggle');
    const copyButton = event.target.closest('.tool-call-copy');
    if (!rawToggle && !copyButton) return;

    const card = event.target.closest('.tool-call-card');
    if (!card) return;
    const raw = card.dataset.toolRaw || '';
    const rawPanel = card.querySelector('.tool-call-raw');

    if (rawToggle) {
      const open = rawPanel?.hidden ?? true;
      if (rawPanel) rawPanel.hidden = !open;
      rawToggle.setAttribute('aria-expanded', String(open));
      rawToggle.textContent = open ? t('toolHideRaw') : t('toolViewRaw');
      return;
    }

    await copyText(raw);
    copyButton.textContent = t('toolCopied');
    window.setTimeout(() => {
      if (copyButton.isConnected) {
        copyButton.textContent = t('toolCopyRequest');
      }
    }, 1600);
  }

  function setupBacklinks(refs, onOpen) {
    reader.querySelector('.backlink-section')?.remove();
    if (!refs?.length) return;
    const section = document.createElement('section');
    section.className = 'backlink-section';
    section.innerHTML = `
      <div class="backlink-title"></div>
      <div class="backlink-list"></div>`;
    section.querySelector('.backlink-title').textContent =
      t('backlinksTitle', { count: refs.length });
    const list = section.querySelector('.backlink-list');
    const renderRef = ref => {
      const row = document.createElement('div');
      row.className = 'backlink-row';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'backlink-document';
      button.innerHTML =
        `<span class="backlink-chevron">${ref.headings?.length ? '›' : ''}</span>`
        + '<span class="backlink-icon">▧</span>'
        + '<span class="backlink-name"></span>';
      button.querySelector('.backlink-name').textContent = ref.name;
      button.addEventListener('click', event => {
        if (!event.target.closest('.backlink-chevron')) return onOpen(ref.path);
        if (!ref.headings?.length) return;
        row.classList.toggle('expanded');
        const children = row.querySelector('.backlink-headings');
        if (children) children.hidden = !row.classList.contains('expanded');
      });
      row.appendChild(button);
      if (ref.headings?.length) {
        const headings = document.createElement('div');
        headings.className = 'backlink-headings';
        headings.hidden = true;
        ref.headings.forEach(heading => {
          const child = document.createElement('button');
          child.type = 'button';
          child.className = 'backlink-heading';
          child.textContent = heading.text;
          child.addEventListener('click', () => onOpen(ref.path, heading.anchor));
          headings.appendChild(child);
        });
        row.appendChild(headings);
      }
      return row;
    };
    const renderVisible = refs => list.replaceChildren(...refs.map(renderRef));
    renderVisible(refs.slice(0, 5));
    if (refs.length > 5) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'backlink-more';
      more.textContent = t('backlinksExpandAll', { count: refs.length });
      more.addEventListener('click', () => {
        const showingAll = more.dataset.showAll === 'true';
        more.dataset.showAll = String(!showingAll);
        renderVisible(showingAll ? refs.slice(0, 5) : refs);
        more.textContent = showingAll
          ? t('backlinksExpandAll', { count: refs.length })
          : t('backlinksCollapse');
      });
      section.appendChild(more);
    }
    reader.querySelector('.document')?.appendChild(section);
  }

  function clearDocumentReturn() {
    reader.querySelector('.document-return-button')?.remove();
  }

  function showDocumentReturn(onReturn) {
    clearDocumentReturn();
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'document-return-button';
    button.textContent = `← ${t('backToPreviousNote')}`;
    button.addEventListener('click', () => {
      button.remove();
      onReturn();
    });
    reader.appendChild(button);
  }

  function savePosition() {
    if (!currentPath) return;
    localStorage.setItem(`dunote-reading-position:${currentPath}`, String(reader.scrollTop));
  }

  function scheduleSavePosition() {
    if (positionTimer) return;
    positionTimer = setTimeout(() => {
      positionTimer = null;
      savePosition();
    }, 180);
  }

  function restorePosition() {
    if (!currentPath) return;
    const saved = Number(localStorage.getItem(`dunote-reading-position:${currentPath}`));
    if (!Number.isFinite(saved) || saved <= 0) return;
    requestAnimationFrame(() => reader.scrollTo({ top: saved, behavior: 'auto' }));
  }

  function showLinkPreview(link, href) {
    preview?.remove();
    preview = document.createElement('div');
    preview.className = 'link-preview-card';
    preview.innerHTML = '<strong></strong><span></span><div class="link-preview-actions"></div>';
    preview.querySelector('strong').textContent = link.textContent.trim() || href;
    preview.querySelector('span').textContent = href;
    const actions = preview.querySelector('.link-preview-actions');
    const open = document.createElement('a');
    open.href = href;
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    open.textContent = t('openLink');
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = t('closePreview');
    close.addEventListener('click', () => { preview?.remove(); preview = null; });
    actions.append(open, close);
    reader.appendChild(preview);
  }

  function jumpTo(target, { origin } = {}) {
    if (!target) return;
    if (origin) {
      returnAnchor = origin;
      showReturnButton();
    }
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.remove('heading-pulse');
    requestAnimationFrame(() => target.classList.add('heading-pulse'));
  }

  function showReturnButton() {
    clearTimeout(returnTimer);
    let button = reader.querySelector('.return-anchor-button');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'return-anchor-button';
      button.textContent = t('backToOrigin');
      button.addEventListener('click', () => {
        returnAnchor?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        hideReturnButton();
      });
      reader.appendChild(button);
    }
    button.hidden = false;
    returnTimer = setTimeout(hideReturnButton, 20000);
  }

  function hideReturnButton() {
    clearTimeout(returnTimer);
    returnAnchor = null;
    const button = reader.querySelector('.return-anchor-button');
    if (button) button.hidden = true;
  }

  function openFind() {
    if (!reader.querySelector('.markdown-body')) return;
    findPanel.hidden = false;
    findInput.focus();
    findInput.select();
  }

  function closeFind() {
    findPanel.hidden = true;
    resetSearch();
    reader.focus();
  }

  function updateSearch() {
    clearSearchMarks();
    const query = findInput.value.trim();
    searchMatches = [];
    searchIndex = -1;
    if (!query) {
      findCount.textContent = '0/0';
      return;
    }
    const body = reader.querySelector('.markdown-body');
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
      if (!walker.currentNode.parentElement.closest('script, style, .find-panel')) {
        nodes.push(walker.currentNode);
      }
    }
    const needle = query.toLocaleLowerCase();
    nodes.forEach(node => {
      const text = node.nodeValue;
      const lower = text.toLocaleLowerCase();
      let offset = 0;
      const pieces = [];
      let match;
      while ((match = lower.indexOf(needle, offset)) !== -1) {
        pieces.push(document.createTextNode(text.slice(offset, match)));
        const mark = document.createElement('mark');
        mark.className = 'search-match';
        mark.textContent = text.slice(match, match + query.length);
        pieces.push(mark);
        searchMatches.push(mark);
        offset = match + query.length;
      }
      if (pieces.length) {
        pieces.push(document.createTextNode(text.slice(offset)));
        node.replaceWith(...pieces);
      }
    });
    if (searchMatches.length) {
      searchIndex = 0;
      activateSearchMatch();
    }
    updateSearchCount();
  }

  function moveSearch(delta) {
    if (!searchMatches.length) return;
    searchIndex = (searchIndex + delta + searchMatches.length) % searchMatches.length;
    activateSearchMatch();
  }

  function activateSearchMatch() {
    searchMatches.forEach((match, index) => {
      match.classList.toggle('current', index === searchIndex);
    });
    searchMatches[searchIndex]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    updateSearchCount();
  }

  function updateSearchCount() {
    findCount.textContent = searchMatches.length
      ? `${searchIndex + 1}/${searchMatches.length}`
      : '0/0';
  }

  function clearSearchMarks() {
    reader.querySelectorAll('mark.search-match').forEach(mark => {
      mark.replaceWith(document.createTextNode(mark.textContent));
    });
    reader.querySelector('.markdown-body')?.normalize();
  }

  function resetSearch() {
    clearSearchMarks();
    searchMatches = [];
    searchIndex = -1;
    findInput.value = '';
    findCount.textContent = '0/0';
  }

  function handleGlobalKeys(event) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
      if (!reader.querySelector('.markdown-body')) return; // no note open → leave browser find
      event.preventDefault();
      openFind();
    }
  }

  function handleReaderKeydown(event) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a' && !event.target.matches('input, textarea')) {
      event.preventDefault();
      selectAllBody();
      return;
    }
    if (event.altKey && event.key.toLowerCase() === 'f' && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      focusMode.toggle();
      return;
    }
    if (event.key === 'Escape' && !findPanel.hidden) {
      closeFind();
      return;
    }
    if (!findPanel.hidden && event.target === findInput && event.key === 'Enter') {
      event.preventDefault();
      moveSearch(event.shiftKey ? -1 : 1);
      return;
    }
    if (event.target.matches('input, textarea, select, button, a')) return;
    const amount = Math.max(240, reader.clientHeight * .9);
    if (event.key === ' ' || event.key === 'PageDown') {
      event.preventDefault();
      reader.scrollBy({ top: event.shiftKey ? -amount : amount, behavior: 'smooth' });
    } else if (event.key === 'PageUp') {
      event.preventDefault();
      reader.scrollBy({ top: -amount, behavior: 'smooth' });
    } else if (event.key === 'Home') {
      event.preventDefault();
      reader.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (event.key === 'End') {
      event.preventDefault();
      reader.scrollTo({ top: reader.scrollHeight, behavior: 'smooth' });
    }
  }

  function handleSelectionClick(event) {
    const target = event.target.closest('.markdown-body *');
    if (!target || target.closest('a, button, input, textarea, select, .code-actions, .language-menu')) return;
    const now = performance.now();
    const sameTarget = lastClick?.target === target;
    const fast = sameTarget && now - lastClick.time < 420;
    if (!fast) {
      lastClick = { target, time: now };
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const count = lastClick.count === 2 ? 3 : 2;
    lastClick = { target, time: now, count };
    window.clearTimeout(clickTimer);
    clickTimer = window.setTimeout(() => {
      if (count === 2) selectDoubleClickTarget(target, event);
      else selectBlock(target);
      lastClick = null;
    }, 0);
  }

  function handleSelectionDoubleClick(event) {
    const target = event.target.closest('.markdown-body *');
    if (!target || target.closest('a, button, input, textarea, select, .code-actions, .language-menu')) return;
    event.preventDefault();
    event.stopPropagation();
    selectDoubleClickTarget(target, event);
  }

  function selectDoubleClickTarget(target, event) {
    const code = target.closest('code');
    const textNode = textNodeAtPoint(target, event);
    if (code && textNode) {
      const range = codeRangeForText(textNode, event.clientX, event.clientY);
      if (range) return applySelection(range);
    }
    const range = bracketOrWordRange(target, textNode, event);
    if (range) applySelection(range);
  }

  function selectBlock(target) {
    const block = target.closest('h1,h2,h3,h4,h5,h6,p,blockquote,ul,ol,pre,table,hr,figure,.mermaid-block,.math-block');
    if (!block) return;
    const range = document.createRange();
    range.selectNodeContents(block);
    applySelection(range);
  }

  function applySelection(range) {
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  function textNodeAtPoint(target, event) {
    const point = document.caretRangeFromPoint?.(event.clientX, event.clientY)
      || document.caretPositionFromPoint?.(event.clientX, event.clientY);
    const pointNode = point?.startContainer || point?.offsetNode;
    if (pointNode?.nodeType === Node.TEXT_NODE && target.contains(pointNode)) {
      return pointNode;
    }
    if (target.nodeType === Node.TEXT_NODE) return target;
    const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.textContent?.trim()) return node;
    }
    return null;
  }

  function bracketOrWordRange(target, textNode, event) {
    if (!textNode) return null;
    const text = textNode.textContent || '';
    const offset = textOffsetAtPoint(textNode, event);
    const pairs = {
      '(': ')', ')': '(',
      '[': ']', ']': '[',
      '{': '}', '}': '{',
      '（': '）', '）': '（',
      '［': '］', '］': '［',
      '｛': '｝', '｝': '｛',
      '【': '】', '】': '【',
      '「': '」', '」': '「',
      '『': '』', '』': '『',
      '〈': '〉', '〉': '〈',
      '《': '》', '》': '《'
    };
    const char = text[offset] || text[offset - 1];
    if (pairs[char]) {
      const opening = '([{（［｛【「『〈《'.includes(char);
      const pairOpen = opening ? char : pairs[char];
      const open = opening ? offset : text.lastIndexOf(pairOpen, offset);
      const close = open >= 0 ? matchingBracketEnd(text, open, pairOpen, pairs[pairOpen]) : -1;
      if (open >= 0 && close >= open) return makeTextRange(textNode, open, close + 1);
    }
    const isLatin = /[A-Za-z0-9_]/.test(char || '');
    const boundary = isLatin
      ? /[^A-Za-z0-9_]/
      : /[，。！？；：、,.!?;:\s()[\]{}（）［］｛｝【】「」『』〈〉《》]/;
    let start = offset;
    let end = offset;
    while (start > 0 && !boundary.test(text[start - 1])) start--;
    while (end < text.length && !boundary.test(text[end])) end++;
    return start < end ? makeTextRange(textNode, start, end) : null;
  }

  function codeRangeForText(textNode, x, y) {
    const text = textNode.textContent || '';
    const offset = textOffsetAtPoint(textNode, { clientX: x, clientY: y });
    const pairs = { '(': ')', '[': ']', '{': '}' };
    const char = text[offset] || text[offset - 1];
    if (!pairs[char]) return bracketOrWordRange(textNode, textNode, { clientX: x, clientY: y });
    const open = offset;
    const close = matchingBracketEnd(text, open, char, pairs[char]);
    if (close < 0) return null;
    return makeTextRange(textNode, open, close + 1);
  }

  function matchingBracketEnd(text, open, openChar, closeChar) {
    let depth = 0;
    for (let index = open; index < text.length; index++) {
      if (text[index] === openChar) depth++;
      else if (text[index] === closeChar && --depth === 0) return index;
    }
    return -1;
  }

  function textOffsetAtPoint(textNode, event) {
    const range = document.caretRangeFromPoint?.(event.clientX, event.clientY)
      || document.caretPositionFromPoint?.(event.clientX, event.clientY);
    if (!range) return 0;
    const node = range.startContainer || range.offsetNode;
    if (node !== textNode) return 0;
    return Math.max(0, Math.min(textNode.textContent.length, range.startOffset ?? range.offset ?? 0));
  }

  function makeTextRange(node, start, end) {
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    return range;
  }

  function slugify(value) {
    return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section';
  }

  function selectAllBody() {
    const body = reader.querySelector('.markdown-body');
    if (!body) return;
    const range = document.createRange();
    range.selectNodeContents(body);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  async function copyText(value) {
    try {
      await navigator.clipboard.writeText(value);
      return;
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
}

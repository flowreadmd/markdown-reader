import { connectPaste } from "./paste-preview.js";
import { installReadingInteractions } from './reading-interactions.js';
import { installImageInteractions } from './image-interactions.js';
import { createMarkdownRenderer } from './markdown-renderer.js';
import { installCodeInteractions } from './code-interactions.js';
import { installStickyTableHeaders } from './table-sticky-header.js';
import { installCopyInteractions } from './copy-interactions.js';
import { installMermaidInteractions } from './mermaid-interactions.js';
import { installKatexInteractions } from './katex-interactions.js';
import { t } from './i18n.js';

(() => {
  const state = {
    root: null,
    selected: null,
    selectedNode: null,
    handles: new Map(),
    fallbackFiles: new Map(),
    objectUrls: new Set()
  };
  let currentFileMtime = 0; // lastModified of the open file, for change detection on refocus
  let documentReturn = null;
  const IDB_NAME = 'dunote-h5', IDB_STORE = 'kv'; // defined before init() runs (initRecentFolder calls idbGet synchronously)
  const tree = document.querySelector('#tree');
  const reader = document.querySelector('#reader');
  const currentPath = document.querySelector('#current-path');
  const folderSummary = document.querySelector('#folder-summary');
  const folderInput = document.querySelector('#folder-input');
  const fileInput = document.querySelector('#file-input');
  const outlineToggle = document.querySelector('#outline-toggle');
  const findToggle = document.querySelector('#find-toggle');
  const findPanel = document.querySelector('#find-panel');
  const findInput = document.querySelector('#find-input');
  const findCount = document.querySelector('#find-count');
  const findPrev = document.querySelector('#find-prev');
  const findNext = document.querySelector('#find-next');
  const findClose = document.querySelector('#find-close');
  const reading = installReadingInteractions({
    reader,
    findPanel,
    findInput,
    findCount,
    findPrev,
    findNext,
    findClose,
    findToggle,
    outlineToggle,
    getCurrentNode: () => state.selectedNode,
    onDocumentLink: (href, node) => openDocumentLink(href, node),
    onSectionRefMissing: label => showError(
      t('errOpenNoteTitle'),
      t('sectionRefMissing', { label })
    )
  });
  const images = installImageInteractions({ reader, refreshIcons });
  const markdownRenderer = createMarkdownRenderer();
  const code = installCodeInteractions({ reader, refreshIcons });
  const tableHeaders = installStickyTableHeaders({ reader });
  installCopyInteractions({ reader });
  const mermaid = installMermaidInteractions({ reader, refreshIcons });
  const katex = installKatexInteractions({ reader });
  refreshIcons();

  const supportsDirPicker = window.isSecureContext && 'showDirectoryPicker' in window;
  const singleFileMode = !supportsDirPicker && window.matchMedia('(pointer: coarse)').matches;
  const choose = () => {
    if (supportsDirPicker) chooseDirectory();
    else if (singleFileMode) fileInput.click();
    else folderInput.click();
  };
  document.querySelector('#choose-folder').addEventListener('click', choose);
  document.querySelector('#choose-folder-main').addEventListener('click', choose);
  document.querySelector('#theme-toggle').addEventListener('click', () => {
    const themes = ['', 'depth', 'paper'];
    const current = document.body.classList.contains('depth')
      ? 1
      : document.body.classList.contains('paper') ? 2 : 0;
    const next = themes[(current + 1) % themes.length];
    document.body.classList.remove('depth');
    document.body.classList.remove('paper');
    if (next) document.body.classList.add(next);
    document.documentElement.style.colorScheme = next === 'depth' ? 'dark' : 'light';
    const brand = document.querySelector('.brand-mark');
    if (brand) brand.src = new URL(next === 'depth' ? 'logo_depth.png' : 'logo_focus.png', import.meta.url).href;
    code.rehighlight();
    mermaid.renderAll(); // re-render diagrams so their colors follow the theme
  });
  setupSidebarResizer();
  initRecentFolder();
  connectPaste(openSingle);
  for (const id of ['open-file', 'open-single']) {
    document.getElementById(id).onclick = () => fileInput.click();
  }
  const params = new URLSearchParams(location.search);
  if (params.get('demo') === 'transformer') {
    fetch(new URL('./examples/transformer.md', import.meta.url)).then(response => {
      if (!response.ok) throw new Error(t('errOpenNoteMsg'));
      return response.text();
    }).then(text => {
      if (!state.selectedNode && !state.root) return openSingle('transformer.md', text);
    }).catch(error => {
      if (!state.selectedNode && !state.root) showError(t('errOpenNoteTitle'), error.message);
    });
  }
  // Re-read the open note when the tab regains focus, so external edits to the
  // Markdown show up without a manual reselect. Only fires for File System
  // Access nodes (the webkitdirectory fallback holds immutable File snapshots).
  window.addEventListener('focus', reloadCurrentFile);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reloadCurrentFile(); });
  folderInput.addEventListener('change', async () => {
    const files = [...folderInput.files].filter(isVisibleMarkdown);
    if (!files.length) return showError(t('errNoMarkdownTitle'), t('errNoMarkdownMsg'));
    state.fallbackFiles = new Map([...folderInput.files].map(file => [file.webkitRelativePath, file]));
    const rootName = files[0].webkitRelativePath.split('/')[0] || t('defaultFolderName');
    state.root = buildFallbackTree(rootName, files);
    folderSummary.textContent = `${rootName} · ${t('notesCount', { count: files.length })}`;
    await expandNode(state.root);
    renderTree();
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    if (!isMarkdownName(file.name)) return showError(t('errNoMarkdownTitle'), t('errNoMarkdownMsg'));
    if (file.size > 8 * 1024 * 1024) return showError(t('errOpenNoteTitle'), t('errFileTooLarge'));
    try {
      await openSingle(file.name, await file.text());
    } catch (error) {
      showError(t('errOpenNoteTitle'), error.message || t('errOpenNoteMsg'));
    }
  });

  async function openSingle(name, text) {
    const node = { name, path: name, kind: 'file', single: true };
    state.selected = null;
    if (state.root) renderTree();
    currentFileMtime = 0;
    currentPath.textContent = name;
    await renderDocument(node, text);
  }

  async function chooseDirectory() {
    try {
      const handle = await window.showDirectoryPicker({ mode: 'read' });
      await loadDirectoryHandle(handle);
      idbSet('lastFolder', { handle, name: handle.name }).catch(() => {});
    } catch (error) {
      if (error.name === 'AbortError') return;
      // Directory picker is unavailable on an insecure LAN origin or can be
      // denied by the browser. Fall back to the classic directory input.
      folderInput.click();
    }
  }

  // Shared load path for both a fresh pick and a recent-folder reopen.
  async function loadDirectoryHandle(handle) {
    state.root = { name: handle.name, handle, kind: 'directory', children: null, expanded: true, path: handle.name };
    state.handles.set(handle.name, handle);
    folderSummary.textContent = `${handle.name} · ${t('reading')}`;
    renderTree();
    await expandNode(state.root);
    const markdownNodes = [];
    await collectMarkdownNodes(state.root, markdownNodes);
    if (!markdownNodes.length) {
      state.root = null;
      state.selected = null;
      state.selectedNode = null;
      folderSummary.textContent = t('folderSummaryEmpty');
      renderTree();
      return showError(t('errNoMarkdownTitle'), t('errNoMarkdownMsg'));
    }
    folderSummary.textContent = `${handle.name} · ${t('markdownFiles')}`;
    renderTree();
  }

  // Reopen the last folder from IndexedDB. The saved handle needs a permission
  // re-grant on a fresh session — the browser requires a user gesture for it,
  // which the click that calls this satisfies.
  async function openRecentFolder(handle) {
    try {
      let perm = handle.queryPermission ? await handle.queryPermission({ mode: 'read' }) : 'granted';
      if (perm !== 'granted' && handle.requestPermission) perm = await handle.requestPermission({ mode: 'read' });
      if (perm !== 'granted') return showError(t('errRecentTitle'), t('errRecentPermMsg'));
      await loadDirectoryHandle(handle);
      idbSet('lastFolder', { handle, name: handle.name }).catch(() => {});
    } catch (error) {
      showError(t('errRecentTitle'), error.message || t('errRecentMissingMsg'));
    }
  }

  // Show a "最近打开" shortcut in the empty state when a handle was persisted.
  async function initRecentFolder() {
    if (!window.isSecureContext || !('showDirectoryPicker' in window)) return;
    let saved;
    try { saved = await idbGet('lastFolder'); } catch (_) { return; }
    if (!saved || !saved.handle) return;
    const holder = tree.querySelector('.tree-empty');
    if (!holder) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'recent-folder';
    btn.innerHTML = `<i data-lucide="clock"></i><span class="recent-folder-name"></span>`;
    btn.querySelector('.recent-folder-name').textContent = t('recentPrefix', { name: saved.name });
    btn.title = t('reopen', { name: saved.name });
    btn.addEventListener('click', () => openRecentFolder(saved.handle));
    holder.appendChild(btn);
    refreshIcons();
  }

  // Expand a directory for display: load its one level of children, then
  // resolve each child directory's collapse chain (look-ahead), mirroring
  // desktop's folderChildren + compactFolderChain providers.
  async function expandNode(terminal) {
    await loadChildren(terminal);
    for (const child of terminal.children || []) {
      if (child.kind === 'directory') await resolveChain(child);
    }
  }

  // Collapse a single-directory chain into one row ("A / B / C"), matching
  // desktop compactDirectoryChain: a level with exactly one entry that is a
  // directory continues the chain; a file, a fork, or an empty level stops it.
  async function resolveChain(node) {
    if (node.chainResolved) return;
    node.chainResolved = true;
    node.chain = [];
    let current = node;
    while (node.chain.length < 64) {
      await loadChildren(current);
      const kids = current.children || [];
      if (kids.length === 1 && kids[0].kind === 'directory') {
        node.chain.push(kids[0]);
        current = kids[0];
      } else {
        break;
      }
    }
    node.chainTerminal = current;
  }

  async function loadChildren(node) {
    if (node.children) return;
    node.children = [];
    try {
      for await (const entry of node.handle.values()) {
        if (entry.name.startsWith('.')) continue;
        if (entry.kind === 'file' && isMarkdownName(entry.name)) {
          node.children.push({ name: stripExtension(entry.name), fileName: entry.name, handle: entry, parentHandle: node.handle, kind: 'file', path: `${node.path}/${entry.name}` });
        } else if (entry.kind === 'directory') {
          const child = { name: entry.name, handle: entry, kind: 'directory', children: null, expanded: false, path: `${node.path}/${entry.name}` };
          if (await hasMarkdown(child.handle)) node.children.push(child);
        }
      }
      node.children.sort(sortNodes);
    } catch (error) {
      node.error = error.message || t('errCantReadDir');
    }
  }

  async function hasMarkdown(handle) {
    try {
      for await (const entry of handle.values()) {
        if (entry.name.startsWith('.')) continue;
        if (entry.kind === 'file' && isMarkdownName(entry.name)) return true;
        if (entry.kind === 'directory' && await hasMarkdown(entry)) return true;
      }
    } catch (_) {
      return true;
    }
    return false;
  }

  function buildFallbackTree(rootName, files) {
    const root = { name: rootName, kind: 'directory', expanded: true, children: [], path: rootName };
    files.forEach(file => {
      const parts = file.webkitRelativePath.split('/').slice(1);
      let node = root;
      parts.forEach((part, index) => {
        const isFile = index === parts.length - 1;
        if (isFile) {
          node.children.push({ name: stripExtension(part), fileName: part, kind: 'file', path: `${node.path}/${part}`, fallbackPath: file.webkitRelativePath });
          return;
        }
        let child = node.children.find(item => item.kind === 'directory' && item.name === part);
        if (!child) {
          child = { name: part, kind: 'directory', expanded: false, children: [], path: `${node.path}/${part}` };
          node.children.push(child);
        }
        node = child;
      });
    });
    sortDeep(root);
    return root;
  }

  function renderTree() {
    tree.replaceChildren();
    if (!state.root) return;
    tree.appendChild(renderNode(state.root, true));
    refreshIcons();
  }
  function renderNode(node, isRoot = false) {
    const terminal = node.chainTerminal || node;
    const label = node.chain?.length
      ? [node, ...node.chain].map(item => item.name).join(' / ')
      : node.name;
    const fragment = document.createDocumentFragment();
    const row = document.createElement('div');
    row.className = `tree-row ${node.kind}`;
    if (state.selected === node.path) row.classList.add('selected');
    row.style.paddingLeft = '8px';
    row.innerHTML = `<span class="tree-arrow">${node.kind === 'directory' ? (node.expanded ? '▾' : '▸') : ''}</span><span class="tree-icon"><i data-lucide="${node.kind === 'directory' ? 'folder' : 'file-text'}"></i></span><span class="tree-name"></span>`;
    const nameEl = row.querySelector('.tree-name');
    nameEl.textContent = label;
    nameEl.title = label; // full name on hover, so truncated (ellipsis) names stay readable
    row.title = terminal.path;
    row.addEventListener('click', async () => {
      if (node.kind === 'file') return openFile(node);
      node.expanded = !node.expanded;
      if (node.expanded) await expandNode(terminal);
      renderTree();
    });
    fragment.appendChild(row);
    if (node.kind === 'directory' && node.expanded) {
      if (terminal.error) {
        const error = document.createElement('div');
        error.className = 'tree-empty';
        error.style.padding = '12px 18px';
        error.textContent = terminal.error;
        fragment.appendChild(error);
      } else if (terminal.children?.length) {
        const children = document.createElement('div');
        children.className = 'tree-children';
        terminal.children.forEach(child => children.appendChild(renderNode(child)));
        fragment.appendChild(children);
      } else if (terminal.children) {
        const empty = document.createElement('div');
        empty.className = 'tree-empty';
        empty.style.padding = '12px 18px';
        empty.textContent = t('noMarkdownFiles');
        fragment.appendChild(empty);
      }
    }
    return fragment;
  }

  async function openFile(node) {
    try {
      const file = node.fallbackPath ? state.fallbackFiles.get(node.fallbackPath) : await node.handle.getFile();
      if (!file || file.size > 8 * 1024 * 1024) throw new Error(t('errFileTooLarge'));
      const text = await file.text();
      currentFileMtime = file.lastModified || 0;
      state.selected = node.path;
      currentPath.textContent = node.path;
      renderTree();
      await renderDocument(node, text);
    } catch (error) {
      showError(t('errOpenNoteTitle'), error.message || t('errOpenNoteMsg'));
    }
  }

  // Re-read the currently open note and re-render only if it changed on disk.
  // Preserves scroll position so a refocus doesn't jump the reader.
  async function reloadCurrentFile() {
    const node = state.selectedNode;
    if (!node || node.fallbackPath || !node.handle) return;
    try {
      const file = await node.handle.getFile();
      if (!file || file.lastModified === currentFileMtime) return;
      const text = await file.text();
      currentFileMtime = file.lastModified || 0;
      const scrollTop = reader.scrollTop;
      await renderDocument(node, text);
      reader.scrollTop = scrollTop;
    } catch (_) {
      // File may have been deleted/moved; leave the current view untouched.
    }
  }

  async function renderDocument(node, markdown) {
    state.selectedNode = node;
    const html = window.marked ? markdownRenderer.renderMarkdown(markdown) : `<pre>${escapeHtml(markdown)}</pre>`;
    reading.prepareDocument();
    reader.querySelector('.markdown-body').innerHTML = window.DOMPurify ? DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, ADD_ATTR: ['data-md-source', 'data-mermaid-source', 'data-math-source', 'data-src', 'data-raw', 'data-tool-name', 'data-tool-raw', 'data-footnote-ref', 'data-footnote-backref', 'data-section-ref', 'data-local-note', 'data-video-src', 'data-video-poster'] }) : escapeHtml(markdown);
    reading.setupHeadingNavigation(node);
    reading.setupFootnotes();
    const backlinks = await computeBacklinks(node);
    reading.setupBacklinks(backlinks, (path, anchor) =>
      openBacklink(path, anchor, node)
    );
    resolveDocumentImages(node);
    resolveDocumentVideos(node);
    code.decorateCodeBlocks();
    mermaid.renderAll();
    katex.renderAll();
    reading.resetSearch();
    tableHeaders.setup();
    images.bindImages();
    refreshIcons();
    // mindMap is an optional, not-yet-wired feature in this build; guard the
    // call so renderDocument never throws "mindMap is not defined" (which would
    // blank every opened note). Works automatically once installMindMap is wired.
    if (typeof mindMap !== 'undefined' && mindMap && mindMap.refresh) mindMap.refresh();
  }

  async function openDocumentLink(href, fromNode) {
    const [encodedPath, encodedHash] = String(href).split('#', 2);
    const rawPath = decodeURIComponent(encodedPath || '');
    const hash = encodedHash ? decodeURIComponent(encodedHash) : '';
    if (!rawPath || !/\.(?:md|markdown)$/i.test(rawPath)) return false;
    const base = (fromNode?.path || '').split('/');
    base.pop();
    const parts = rawPath.split('/');
    for (const part of parts) {
      if (!part || part === '.') continue;
      if (part === '..') base.pop();
      else base.push(part);
    }
    const targetPath = base.join('/');
    const target = findNodeByLink(targetPath, rawPath);
    if (!target || target.kind !== 'file') {
      showError(t('errOpenNoteTitle'), t('errLinkedNoteMissing'));
      return true;
    }
    documentReturn = {
      node: fromNode,
      scrollTop: reader.scrollTop
    };
    await openFile(target);
    reading.showDocumentReturn(async () => {
      const previous = documentReturn?.node;
      const previousScroll = documentReturn?.scrollTop || 0;
      documentReturn = null;
      if (!previous) return;
      await openFile(previous);
      reader.scrollTop = previousScroll;
    });
    if (hash) {
      requestAnimationFrame(() => {
        const decoded = decodeURIComponent(hash).toLowerCase();
        const targetHeading = [...reader.querySelectorAll('h1,h2,h3,h4,h5,h6')]
          .find(heading => heading.dataset.headingSlug?.toLowerCase() === decoded
            || heading.id.toLowerCase() === decoded
            || heading.textContent.trim().toLowerCase() === decoded);
        targetHeading?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
    return true;
  }

  async function openBacklink(path, anchor, fromNode) {
    const target = typeof path === 'object' ? path : findNode(state.root, path);
    if (!target) {
      showError(t('errOpenNoteTitle'), t('errLinkedNoteMissing'));
      return;
    }
    documentReturn = {
      node: fromNode,
      scrollTop: reader.scrollTop
    };
    await openFile(target);
    reading.showDocumentReturn(async () => {
      const previous = documentReturn?.node;
      const previousScroll = documentReturn?.scrollTop || 0;
      documentReturn = null;
      if (!previous) return;
      await openFile(previous);
      reader.scrollTop = previousScroll;
    });
    if (anchor) {
      requestAnimationFrame(() => {
        reader.querySelector(`[data-section-label="${CSS.escape(anchor)}"]`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }

  async function computeBacklinks(targetNode) {
    if (!targetNode || !state.root) return [];
    const files = [];
    await collectMarkdownNodes(state.root, files);
    const refs = [];
    for (const node of files) {
      if (node.path === targetNode.path) continue;
      const file = node.fallbackPath
        ? state.fallbackFiles.get(node.fallbackPath)
        : await node.handle.getFile();
      if (!file) continue;
      const text = await file.text();
      const result = findLinkHeadings(text, node, targetNode.path);
      if (result.matched) {
        refs.push({ path: node, name: node.name, headings: result.headings });
      }
    }
    return refs.sort((a, b) => a.name.localeCompare(b.name));
  }

  async function collectMarkdownNodes(node, result) {
    if (!node) return;
    if (node.kind === 'file') {
      result.push(node);
      return;
    }
    await loadChildren(node);
    for (const child of node.children || []) {
      await collectMarkdownNodes(child, result);
    }
    for (const child of node.chain || []) {
      await collectMarkdownNodes(child, result);
    }
  }

  function findLinkHeadings(markdown, fromNode, targetPath) {
    const headings = [];
    let current = null;
    let matched = false;
    for (const line of markdown.split(/\r?\n/)) {
      const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        const text = heading[2].replace(/[*_`~]/g, '').trim();
        current = { text, anchor: slugify(text) };
        continue;
      }
      const links = line.match(/\]\(([^)\s]+)(?:\s+[^)]*)?\)/g) || [];
      if (!links.some(link => isLinkToTarget(link, fromNode, targetPath))) continue;
      matched = true;
      if (current && !headings.some(item => item.anchor === current.anchor)) {
        headings.push(current);
      }
    }
    return { matched, headings };
  }

  function isLinkToTarget(rawLink, fromNode, targetPath) {
    const match = rawLink.match(/\]\(([^)\s]+)/);
    if (!match) return false;
    const href = match[1].split('#', 1)[0];
    if (!/\.(?:md|markdown)$/i.test(href)) return false;
    const base = fromNode.path.split('/');
    base.pop();
    for (const part of href.split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') base.pop();
      else base.push(part);
    }
    return base.join('/') === targetPath;
  }

  function slugify(value) {
    return String(value).toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '');
  }

  function findNode(node, path) {
    if (!node) return null;
    if (node.path === path) return node;
    for (const child of node.children || []) {
      const hit = findNode(child, path);
      if (hit) return hit;
    }
    for (const child of node.chain || []) {
      const hit = findNode(child, path);
      if (hit) return hit;
    }
    return null;
  }

  function findNodeByLink(targetPath, rawPath) {
    const exact = findNode(state.root, targetPath);
    if (exact) return exact;
    const normalized = normalizePath(rawPath);
    const candidates = [];
    collectFileNodes(state.root, candidates);
    return candidates.find(node => normalizePath(node.path) === normalized)
      || candidates.find(node => node.fileName === rawPath.split('/').pop())
      || null;
  }

  function collectFileNodes(node, result) {
    if (!node) return;
    if (node.kind === 'file') {
      result.push(node);
      return;
    }
    (node.children || []).forEach(child => collectFileNodes(child, result));
    (node.chain || []).forEach(child => collectFileNodes(child, result));
  }

  function normalizePath(value) {
    const parts = decodeURIComponent(String(value || '')).split('/');
    const result = [];
    for (const part of parts) {
      if (!part || part === '.') continue;
      if (part === '..') result.pop();
      else result.push(part);
    }
    return result.join('/').toLowerCase();
  }

  async function resolveDocumentImages(node) {
    state.objectUrls.forEach(url => URL.revokeObjectURL(url));
    state.objectUrls.clear();
    const images = [...reader.querySelectorAll('.markdown-image')];
    for (const image of images) {
      const source = image.dataset.src || '';
      if (/^(?:https?:|data:|blob:)/i.test(source)) {
        image.removeAttribute('src');
        const caption = image.parentElement?.querySelector('figcaption');
        if (caption) caption.textContent = source.startsWith('http') ? t('imgRemoteNotLoaded', { alt: image.alt || t('imgDefaultAlt') }) : t('imgUnsupportedSource');
        continue;
      }
      try {
        const file = node.fallbackPath
          ? await fallbackImageFile(node, source)
          : await handleImageFile(node, source);
        if (file) {
          const url = URL.createObjectURL(file);
          state.objectUrls.add(url);
          image.src = url;
          const caption = image.parentElement?.querySelector('figcaption');
          if (caption) caption.textContent = image.alt;
        } else {
          const caption = image.parentElement?.querySelector('figcaption');
          if (caption) caption.textContent = t('imgFileMissing', { alt: image.alt || t('imgDefaultAlt') });
        }
      } catch (_) {
        image.removeAttribute('src');
      }
    }
    groupImageRows();
  }

  // 视频块：与图片同一条路 —— 按当前笔记的文件句柄解析出 File、转成 blob URL 再交给
  // <video>。渲染阶段拿不到文件（先出 HTML、后解析句柄），所以 renderer 只输出占位。
  // 外链在 renderer 那侧就没生成占位：H5 阅读器不替用户向第三方发请求（与图片同口径）。
  //
  // **懒挂载**：不再对每个占位都立刻建 <video>。30 段视频就是 30 个媒体元素 + 30 次
  // 元数据解析 + 30 张 poster 解码，iOS Safari 对同页媒体元素数量有硬限制，超了直接
  // 播不了。现在先只画一张 poster 图，滚到 400px 内（或用户点一下）才真的挂 <video>。
  async function resolveDocumentVideos(node) {
    const holders = [...reader.querySelectorAll('.video-holder[data-video-src]')];
    const observer =
      typeof window.IntersectionObserver === 'function'
        ? new IntersectionObserver(
            entries => {
              for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                observer.unobserve(entry.target);
                if (typeof entry.target.__mountVideo === 'function') {
                  entry.target.__mountVideo();
                }
              }
            },
            { rootMargin: '400px 0px' },
          )
        : null;
    for (const holder of holders) {
      const source = holder.dataset.videoSrc || '';
      try {
        const file = node.fallbackPath
          ? await fallbackImageFile(node, source)
          : await handleImageFile(node, source);
        if (!file) {
          holder.innerHTML = `<p class="video-missing">${escapeHtml(t('videoFileMissing'))}</p>`;
          continue;
        }
        const url = URL.createObjectURL(file);
        state.objectUrls.add(url);
        let posterUrl = '';
        const posterSource = holder.dataset.videoPoster || '';
        if (posterSource) {
          try {
            const poster = node.fallbackPath
              ? await fallbackImageFile(node, posterSource)
              : await handleImageFile(node, posterSource);
            if (poster) {
              posterUrl = URL.createObjectURL(poster);
              state.objectUrls.add(posterUrl);
            }
          } catch (_) {
            // 海报只是静帧，取不到不影响播放。
          }
        }
        let mounted = false;
        holder.__mountVideo = (autoplay = false) => {
          if (mounted) return;
          mounted = true;
          const video = document.createElement('video');
          video.className = 'markdown-video';
          video.controls = true;
          video.playsInline = true;
          video.preload = 'metadata';
          video.src = url;
          if (posterUrl) video.poster = posterUrl;
          holder.replaceWith(video);
          if (autoplay) {
            const played = video.play();
            if (played && typeof played.catch === 'function') played.catch(() => {});
          }
        };
        holder.innerHTML = posterUrl
          ? `<img class="video-poster" src="${escapeHtml(posterUrl)}" alt=""><span class="video-poster-play"></span>`
          : '<span class="video-poster-play"></span>';
        // 有海报时不该再套一圈虚线（那是「还没解析出来」的占位样式）。
        if (posterUrl) holder.style.border = '0';
        holder.addEventListener('click', () => holder.__mountVideo(true));
        if (observer) observer.observe(holder);
        else holder.__mountVideo();
      } catch (_) {
        holder.innerHTML = `<p class="video-missing">${escapeHtml(t('videoFileMissing'))}</p>`;
      }
    }
  }

  // Lay consecutive standalone LOCAL images side by side, mirroring desktop
  // groupImageRows: only image-only paragraphs backed by a resolved local file
  // participate; a text/inline/external/missing image breaks the run. Rows hold
  // up to 3, and a trailing lone image is avoided (4 → 2+2, 5 → 3+2).
  function groupImageRows() {
    const body = reader.querySelector('.markdown-body');
    if (!body) return;
    const units = [...body.children];
    let i = 0;
    while (i < units.length) {
      const figure = imageFigureOf(units[i]);
      if (!figure || !isLocalResolved(figure)) { i++; continue; }
      // Collect a run of resolved local images. Blank <p> artifacts (a bare
      // `![](…)` parses to `<p></p><figure>…</figure><p></p>`) sit between the
      // figures — skip them without breaking the run; real content breaks it.
      const figures = [];
      let j = i;
      while (j < units.length) {
        const fig = imageFigureOf(units[j]);
        if (fig) {
          if (!isLocalResolved(fig)) break;
          figures.push(fig);
          j++;
        } else if (isBlankParagraph(units[j])) {
          j++;
        } else {
          break;
        }
      }
      if (figures.length >= 2) {
        let offset = 0;
        let left = figures.length;
        while (left >= 2) {
          const take = left === 4 ? 2 : left >= 3 ? 3 : left;
          wrapImageRow(figures.slice(offset, offset + take), body);
          offset += take;
          left -= take;
        }
        for (let k = i; k < j; k++) {
          if (isBlankParagraph(units[k]) && units[k].parentNode) units[k].remove();
        }
      }
      i = j;
    }
  }

  function imageFigureOf(element) {
    if (!(element instanceof HTMLElement)) return null;
    if (element.classList.contains('markdown-image-figure')) return element;
    if (element.tagName !== 'P') return null;
    let figure = null;
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent.trim()) return null;
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (figure || !node.classList.contains('markdown-image-figure')) return null;
        figure = node;
      }
    }
    return figure;
  }

  function isBlankParagraph(element) {
    return element instanceof HTMLElement && element.tagName === 'P'
      && element.children.length === 0 && element.textContent.trim() === '';
  }

  function isLocalResolved(figure) {
    const image = figure.querySelector('img.markdown-image');
    return !!image && (image.getAttribute('src') || '').startsWith('blob:');
  }

  function wrapImageRow(figures, body) {
    const row = document.createElement('div');
    row.className = 'image-row';
    body.insertBefore(row, figures[0]);
    for (const figure of figures) {
      const cell = document.createElement('div');
      cell.className = 'image-cell';
      cell.appendChild(figure);
      row.appendChild(cell);
    }
  }

  async function handleImageFile(node, source) {
    if (!node.parentHandle) return null;
    const parts = decodeURIComponent(source.split(/[?#]/)[0]).split('/').filter(part => part && part !== '.');
    let directory = node.parentHandle;
    parts.pop();
    for (const part of parts) directory = await directory.getDirectoryHandle(part);
    const fileName = decodeURIComponent(source.split(/[?#]/)[0]).split('/').filter(Boolean).pop();
    return fileName ? (await directory.getFileHandle(fileName)).getFile() : null;
  }

  async function fallbackImageFile(node, source) {
    const base = node.fallbackPath.split('/');
    base.pop();
    const parts = decodeURIComponent(source.split(/[?#]/)[0]).split('/');
    for (const part of parts) {
      if (!part || part === '.') continue;
      if (part === '..') base.pop();
      else base.push(part);
    }
    return state.fallbackFiles.get(base.join('/')) || null;
  }

  function refreshIcons() {
    if (window.lucide) window.lucide.createIcons({ attrs: { 'aria-hidden': 'true' } });
  }
  function showError(title, message) {
    reader.innerHTML = `<div class="reader-error"><h2></h2><p></p></div>`;
    reader.querySelector('h2').textContent = title;
    reader.querySelector('p').textContent = message;
  }
  function isMarkdown(file) { return isMarkdownName(file.name); }
  // Fallback (webkitdirectory) has no per-entry listing, so apply desktop's
  // dotfile rule here: skip a note if any path segment below the picked root
  // starts with '.' (hidden files and hidden directories like .git/.obsidian).
  function isVisibleMarkdown(file) {
    if (!isMarkdownName(file.name)) return false;
    return !file.webkitRelativePath.split('/').slice(1).some(part => part.startsWith('.'));
  }
  function isMarkdownName(name) { return /\.(md|markdown)$/i.test(name); }
  function stripExtension(name) { return name.replace(/\.(md|markdown)$/i, ''); }
  // Match desktop folder_browser_service: directories first, then name
  // compared case-insensitively by code unit (Dart's toLowerCase().compareTo),
  // not locale collation — otherwise the order drifts from the desktop tree.
  function sortNodes(a, b) {
    if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1;
    const an = a.name.toLowerCase();
    const bn = b.name.toLowerCase();
    return an < bn ? -1 : an > bn ? 1 : 0;
  }
  function sortDeep(node) { node.children.sort(sortNodes); node.children.filter(child => child.kind === 'directory').forEach(sortDeep); }
  function escapeHtml(value) { return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char])); }

  // Minimal IndexedDB key/value store — used to persist the last folder handle
  // (a FileSystemDirectoryHandle is structured-cloneable; cookies/localStorage
  // can only hold strings, so they can't round-trip a handle).
  function idbOpen() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function idbSet(key, value) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async function idbGet(key) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  // Draggable divider between the sidebar and the reader. Width is driven by the
  // --sidebar-w CSS var on .app-shell; drag clamps it between MIN/MAX and the
  // last value is remembered across reloads.
  function setupSidebarResizer() {
    const MIN = 200, MAX = 520, KEY = 'dunote-sidebar-w';
    const shell = document.querySelector('.app-shell');
    const handle = document.querySelector('#sidebar-resizer');
    if (!shell || !handle) return;
    const apply = (w) => shell.style.setProperty('--sidebar-w', `${Math.round(w)}px`);
    const saved = parseInt(localStorage.getItem(KEY) || '', 10);
    if (saved >= MIN && saved <= MAX) apply(saved);
    let dragging = false;
    const onMove = (e) => {
      if (!dragging) return;
      apply(Math.max(MIN, Math.min(MAX, e.clientX)));
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      handle.classList.remove('dragging');
      document.body.classList.remove('resizing');
      const w = parseInt(getComputedStyle(shell).getPropertyValue('--sidebar-w'), 10);
      if (w) localStorage.setItem(KEY, String(w));
    };
    handle.addEventListener('pointerdown', (e) => {
      dragging = true;
      handle.classList.add('dragging');
      document.body.classList.add('resizing');
      handle.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    });
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('lostpointercapture', onUp);
    // Keyboard: arrow keys nudge the width for accessibility.
    handle.addEventListener('keydown', (e) => {
      const cur = parseInt(getComputedStyle(shell).getPropertyValue('--sidebar-w'), 10) || 286;
      if (e.key === 'ArrowLeft') { apply(Math.max(MIN, cur - 16)); localStorage.setItem(KEY, String(Math.max(MIN, cur - 16))); }
      else if (e.key === 'ArrowRight') { apply(Math.min(MAX, cur + 16)); localStorage.setItem(KEY, String(Math.min(MAX, cur + 16))); }
    });
  }

  // On a touch device without the directory picker, only a single file can be
  // opened — relabel the "choose folder" copy so it matches what will happen.
  if (singleFileMode) {
    document.body.classList.add('reader-single');
    const mainBtnLabel = document.querySelector('#choose-folder-main span');
    if (mainBtnLabel) mainBtnLabel.textContent = t('chooseFileMain');
    const desc = document.querySelector('.reader-empty [data-i18n-html="heroDescHtml"]');
    if (desc) desc.innerHTML = t('heroDescMobileHtml');
  }
})();

import { t } from './i18n.js';

export function installKatexInteractions({ reader }) {
  let katexPromise;

  return { renderAll };

  async function renderAll() {
    const blocks = [...reader.querySelectorAll('.math-block, .math-inline')];
    if (!blocks.length) return;
    let katex;
    try {
      katex = await getKatex();
    } catch (_) {
      blocks.forEach(el => showFallback(el, t('formulaRenderFailed')));
      return;
    }
    for (const el of blocks) {
      const source = decodeMathSource(el.dataset.mathSource || '');
      const displayMode = el.classList.contains('math-block');
      try {
        katex.render(source, el, { displayMode, throwOnError: true });
      } catch (_) {
        showFallback(el, t('formulaSyntaxError'), source, displayMode);
      }
    }
  }

  function showFallback(el, message, sourceOverride, displayModeOverride) {
    const source = sourceOverride ?? decodeMathSource(el.dataset.mathSource || '');
    const displayMode = displayModeOverride ?? el.classList.contains('math-block');
    el.innerHTML = '';
    el.classList.add('math-fallback');
    if (displayMode) {
      const note = document.createElement('p');
      note.className = 'math-fallback-note';
      note.textContent = message;
      const pre = document.createElement('pre');
      pre.textContent = source;
      el.appendChild(note);
      el.appendChild(pre);
    } else {
      el.textContent = `$${source}$`;
      el.title = message;
    }
  }

  function decodeMathSource(value) {
    try {
      return decodeURIComponent(escape(atob(value)));
    } catch (_) {
      return value;
    }
  }

  async function getKatex() {
    if (!katexPromise) {
      katexPromise = ensureStylesheet()
        .then(() => import('./vendor/katex/katex.min.js'))
        .then(module => module.default || window.katex);
    }
    return katexPromise;
  }

  function ensureStylesheet() {
    if (document.querySelector('link[data-katex-stylesheet]')) return Promise.resolve();
    return new Promise(resolve => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = new URL('./vendor/katex/katex.min.css', import.meta.url).href;
      link.dataset.katexStylesheet = 'true';
      link.addEventListener('load', resolve, { once: true });
      link.addEventListener('error', resolve, { once: true });
      document.head.appendChild(link);
    });
  }
}

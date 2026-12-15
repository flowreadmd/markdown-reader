// Shared zoom/pan overlay used by both images and Mermaid diagrams, mirroring
// desktop's single _LightboxShell (image_lightbox.dart): scroll-to-zoom,
// drag-to-pan (only when zoomed), Esc / tap-scrim / close-button to dismiss.
// Images pass a navigable set (prev/next + arrow keys); diagrams don't.
import { t } from './i18n.js';

export function openLightbox({ slides, index = 0, allowNav = false, refreshIcons }) {
  if (!slides.length) return;
  const nav = allowNav && slides.length > 1;
  const trigger = document.activeElement;
  const state = { index, scale: 1, x: 0, y: 0, content: null };

  const box = document.createElement('div');
  box.className = 'image-lightbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.innerHTML =
    `<button class="lightbox-close" type="button" aria-label="${t('closePreview')}" title="${t('closePreview')}"><i data-lucide="x"></i></button>`
    + (nav ? `<button class="lightbox-prev" type="button" aria-label="${t('prevImage')}" title="${t('prevImage')}"><i data-lucide="chevron-left"></i></button>` : '')
    + '<div class="lightbox-stage"></div>'
    + (nav ? `<button class="lightbox-next" type="button" aria-label="${t('nextImage')}" title="${t('nextImage')}"><i data-lucide="chevron-right"></i></button>` : '')
    + '<div class="lightbox-caption"></div>';
  document.body.appendChild(box);
  const stage = box.querySelector('.lightbox-stage');
  const caption = box.querySelector('.lightbox-caption');

  box.addEventListener('click', event => {
    if (event.target === box || event.target === stage) close();
  });
  box.querySelector('.lightbox-close').addEventListener('click', close);
  if (nav) {
    box.querySelector('.lightbox-prev').addEventListener('click', () => move(-1));
    box.querySelector('.lightbox-next').addEventListener('click', () => move(1));
  }
  box.addEventListener('wheel', onWheel, { passive: false });
  document.addEventListener('keydown', onKey);

  render();
  refreshIcons?.();
  box.querySelector('.lightbox-close').focus();

  function render() {
    const slide = slides[state.index];
    const content = buildContent(slide);
    content.classList.add('lightbox-content');
    content.addEventListener('pointerdown', startDrag);
    stage.replaceChildren(content);
    state.content = content;
    applyTransform();
    const label = slide.caption || '';
    caption.textContent = nav
      ? (label ? `${label} · ${state.index + 1}/${slides.length}` : `${state.index + 1}/${slides.length}`)
      : label;
  }

  function buildContent(slide) {
    if (slide.type === 'svg') {
      const wrap = document.createElement('div');
      wrap.className = 'lightbox-svg';
      wrap.innerHTML = slide.markup || '';
      return wrap;
    }
    const img = document.createElement('img');
    img.src = slide.src;
    img.alt = slide.alt || '';
    return img;
  }

  function applyTransform() {
    if (state.content) {
      state.content.style.transform = `translate(${state.x}px, ${state.y}px) scale(${state.scale})`;
    }
  }

  function move(delta) {
    state.index = (state.index + delta + slides.length) % slides.length;
    state.scale = 1;
    state.x = 0;
    state.y = 0;
    render();
    refreshIcons?.();
  }

  function onWheel(event) {
    event.preventDefault();
    state.scale = Math.min(8, Math.max(1, state.scale + (event.deltaY < 0 ? 0.2 : -0.2)));
    if (state.scale === 1) { state.x = 0; state.y = 0; }
    applyTransform();
  }

  function startDrag(event) {
    if (state.scale <= 1) return;
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const originalX = state.x;
    const originalY = state.y;
    const onMove = dragEvent => {
      state.x = originalX + dragEvent.clientX - startX;
      state.y = originalY + dragEvent.clientY - startY;
      applyTransform();
    };
    const stop = () => document.removeEventListener('pointermove', onMove);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', stop, { once: true });
  }

  function onKey(event) {
    if (event.key === 'Escape') close();
    else if (nav && event.key === 'ArrowLeft') move(-1);
    else if (nav && event.key === 'ArrowRight') move(1);
  }

  function close() {
    document.removeEventListener('keydown', onKey);
    box.remove();
    if (trigger && typeof trigger.focus === 'function') trigger.focus();
  }
}

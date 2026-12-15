// Only the same-origin parent can provide text, and only in the embedded view.
export function connectPaste(open) {
  if (parent === window || location.search !== '?from=paste') return;
  const receive = event => {
    if (event.source !== parent || event.origin !== location.origin ||
        event.data?.type !== 'flow:markdown' || typeof event.data.text !== 'string') return;
    window.removeEventListener('message', receive);
    open('Flow Paste.md', event.data.text);
  };
  window.addEventListener('message', receive);
  parent.postMessage({ type: 'flow:ready' }, location.origin);
}

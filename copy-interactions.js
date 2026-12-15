export function installCopyInteractions({ reader }) {
  document.addEventListener('copy', handleCopy);

  return {};

  function handleCopy(event) {
    const body = reader.querySelector('.markdown-body');
    if (!body) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    if (!body.contains(range.commonAncestorContainer)) return;

    const blocks = [...body.children];
    const touched = blocks.filter(block => selection.containsNode(block, true));

    if (touched.length === blocks.length && blocks.length > 0) {
      setClipboardText(event, fullSource(blocks));
      return;
    }
    if (touched.length > 1) {
      setClipboardText(event, touched.map(blockSource).join('\n\n'));
      return;
    }
    // Single block or partial selection: let the browser copy the visible
    // plain text as-is (desktop parity: screen text within one block).
  }

  function fullSource(blocks) {
    return blocks.map(blockSource).join('\n\n');
  }

  function blockSource(block) {
    return block.dataset.mdSource || block.textContent.trim();
  }

  function setClipboardText(event, text) {
    event.preventDefault();
    event.clipboardData.setData('text/plain', text);
  }
}

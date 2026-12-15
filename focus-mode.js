export function installFocusMode({ reader, findPanel, closeFind }) {
  let active = false;

  reader.addEventListener('mousemove', handleMove);
  reader.addEventListener('mouseleave', clear);

  return { toggle, reset: clear, isActive: () => active };

  function toggle() {
    active = !active;
    document.body.classList.toggle('focus-mode', active);
    if (!active) clear();
    if (!findPanel.hidden) closeFind();
  }

  function handleMove(event) {
    if (!active) return;
    const block = event.target.closest('.markdown-body > *');
    if (block) applyHighlight(block);
  }

  function applyHighlight(activeBlock) {
    const body = reader.querySelector('.markdown-body');
    if (!body) return;
    const blocks = [...body.children];
    const activeHeading = activeBlock.matches('h1, h2, h3')
      ? activeBlock
      : precedingHeading(activeBlock, blocks);
    blocks.forEach(block => {
      const inSection = precedingHeading(block, blocks) === activeHeading || block === activeHeading;
      block.classList.toggle('focus-active', block === activeBlock);
      block.classList.toggle('focus-section', inSection && block !== activeBlock);
      block.classList.toggle('focus-dim', !inSection && block !== activeBlock);
    });
    reader.querySelectorAll('.outline-panel a').forEach(link => {
      const heading = activeHeading && document.getElementById(link.getAttribute('href').slice(1));
      link.classList.toggle('focus-current', Boolean(heading) && heading === activeHeading);
    });
  }

  function precedingHeading(block, blocks) {
    const index = blocks.indexOf(block);
    for (let i = index - 1; i >= 0; i -= 1) {
      if (blocks[i].matches('h1, h2, h3')) return blocks[i];
    }
    return null;
  }

  function clear() {
    reader.querySelectorAll('.focus-active, .focus-section, .focus-dim').forEach(block => {
      block.classList.remove('focus-active', 'focus-section', 'focus-dim');
    });
    reader.querySelectorAll('.outline-panel a.focus-current').forEach(link => {
      link.classList.remove('focus-current');
    });
  }
}

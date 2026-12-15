export function installStickyTableHeaders({ reader }) {
  let scheduled = false;
  reader.addEventListener('scroll', schedule, { passive: true });

  return { setup };

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      updateAll();
    });
  }

  function setup() {
    reader.querySelectorAll('.table-scroll').forEach(scroll => {
      scroll.querySelector('.sticky-thead')?.remove();
      const table = scroll.querySelector('table');
      const thead = table?.querySelector('thead');
      if (!table || !thead) return;
      const clone = document.createElement('table');
      clone.className = 'sticky-thead';
      clone.setAttribute('aria-hidden', 'true');
      clone.appendChild(thead.cloneNode(true));
      clone.hidden = true;
      scroll.appendChild(clone);
      // Reposition when the table itself scrolls horizontally.
      scroll.addEventListener('scroll', schedule, { passive: true });
    });
    updateAll();
  }

  function updateAll() {
    const scrolls = reader.querySelectorAll('.table-scroll');
    if (!scrolls.length) return;
    // One reader-box read per frame, shared across every table.
    const readerTop = reader.getBoundingClientRect().top;
    scrolls.forEach(scroll => updateOne(scroll, readerTop));
  }

  function updateOne(scroll, readerTop) {
    const clone = scroll.querySelector('.sticky-thead');
    const table = scroll.querySelector(':scope > table');
    const thead = table?.querySelector('thead');
    if (!clone || !table || !thead) return;
    const tableRect = table.getBoundingClientRect();
    const headHeight = thead.getBoundingClientRect().height;
    const shouldStick = tableRect.top < readerTop && tableRect.bottom > readerTop + headHeight;
    if (!shouldStick) {
      if (!clone.hidden) clone.hidden = true;
      return;
    }
    // Fixed (out-of-flow) overlay: showing/hiding it never changes the
    // document height, so scrolling past a table no longer jumps. Positioned
    // in viewport coords; tableRect.left already reflects horizontal scroll.
    clone.hidden = false;
    clone.style.top = `${readerTop}px`;
    clone.style.left = `${tableRect.left}px`;
    clone.style.width = `${tableRect.width}px`;
  }
}

import { openLightbox } from './lightbox.js';

export function installImageInteractions({ reader, refreshIcons }) {
  function bindImages() {
    reader.querySelectorAll('.markdown-image').forEach(image => {
      image.addEventListener('error', () => image.classList.add('image-missing'));
      image.addEventListener('click', () => {
        if (image.currentSrc) open(image);
      });
      image.tabIndex = 0;
      image.addEventListener('keydown', event => {
        if ((event.key === 'Enter' || event.key === ' ') && image.currentSrc) {
          event.preventDefault();
          open(image);
        }
      });
    });
  }

  function open(image) {
    const images = [...reader.querySelectorAll('.markdown-image')].filter(item => item.currentSrc);
    const slides = images.map(item => ({ type: 'image', src: item.currentSrc, alt: item.alt, caption: item.alt }));
    openLightbox({ slides, index: images.indexOf(image), allowNav: true, refreshIcons });
  }

  return { bindImages };
}

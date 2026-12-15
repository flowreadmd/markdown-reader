import { locale } from './i18n.js';

const storeLabels = {
  en: 'Download for Mac', zh: '下载 Mac 版', 'zh-Hant': '下載 Mac 版',
  ja: 'Mac版をダウンロード', ko: 'Mac용 다운로드', de: 'Für Mac laden',
  fr: 'Télécharger pour Mac', es: 'Descargar para Mac', pt: 'Baixar para Mac',
  it: 'Scarica per Mac', ru: 'Скачать для Mac', nl: 'Download voor Mac',
  pl: 'Pobierz na Maca', tr: 'Mac için indir', id: 'Unduh untuk Mac', vi: 'Tải cho Mac'
};
document.querySelectorAll('[data-store-label]').forEach(function (label) {
  label.textContent = storeLabels[locale()] || storeLabels.en;
});

// Browsers do not report whether an external app opened. Losing focus is a
// best-effort signal; visitors can still use the HTTPS link on other devices.
document.querySelectorAll('[data-mac-store]').forEach(function (link) {
  link.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey || !/Macintosh|Mac OS X/.test(navigator.userAgent)) return;

    event.preventDefault();
    var pageUrl = link.href;
    var leftPage = false;
    function markLeft() { leftPage = true; }
    window.addEventListener('blur', markLeft, { once: true });
    document.addEventListener('visibilitychange', markLeft, { once: true });
    window.location.href = pageUrl.replace(/^https:/, 'macappstore:');
    window.setTimeout(function () {
      window.removeEventListener('blur', markLeft);
      document.removeEventListener('visibilitychange', markLeft);
      if (!leftPage) window.location.href = pageUrl;
    }, 2500);
  });
});

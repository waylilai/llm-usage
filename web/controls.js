// 本機頁與桌面視窗共用的單色圖示。按鈕名稱留在文字或 aria-label。
(() => {
  const paths = {
    refresh:'M20 5v6h-6 M20 11a8.2 8.2 0 1 0-1.6 6.6',
    pin:'M8 4h8 M9 4v6l-3 4v1h12v-1l-3-4V4 M12 15v6',
    down:'M5 12h14', dock:'M18 4v16 M4 12h10 M10 8l4 4-4 4',
    users:'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M5 20v-1.6c0-5.7 14-5.7 14 0V20',
    pulse:'M2 12h5l3-8 4 16 3-8h5',
    bell:'M5 15v-5a7 7 0 0 1 14 0v5l1.4 2H3.6L5 15 M10 20q2 2 4 0',
    web:'M3 4h18v13H3z M8 21h8 M12 17v4 M3 8h18',
    search:'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0 M15.5 15.5 21 21',
    settings:'M4 7h7m5 0h4M4 17h4m5 0h7M11 4.5h5v5h-5zM8 14.5h5v5H8z',
    clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2',
    grid:'M3 4h18v16H3z M3 10h18M3 15h18 M10 4v16',
    more:'M5 12h.1 M12 12h.1 M19 12h.1'
  };
  window.stationIcon = name => `<svg aria-hidden="true" class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === 'more' ? 3 : 1.7}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
  for (const el of document.querySelectorAll('[data-icon]')) {
    el.insertAdjacentHTML('afterbegin',window.stationIcon(el.dataset.icon));
    if (!el.textContent.trim() && el.title) el.setAttribute('aria-label',el.title);
  }
})();

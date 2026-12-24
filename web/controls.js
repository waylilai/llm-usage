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
    wall:'M3 4h18v14H3z M8 21h8 M12 18v3 M6 12h2l2-5 3 8 2-5 1 2h2',
    expand:'M9 4H4v5 M15 4h5v5 M4 15v5h5 M15 20h5v-5',
    shrink:'M4 9h5V4 M20 9h-5V4 M4 15h5v5 M20 15h-5v5',
    sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5 19 19 M19 5l-1.5 1.5 M6.5 17.5 5 19',
    alert:'M12 3 2 20h20L12 3z M12 9v4m0 3v.5',
    energy:'M14 2 5 14h6l-1 8 9-13h-6l1-7z',
    messages:'M3 4h18v13H9l-5 4v-4H3z M8 9h8 M8 12h5',
    code:'M7 6l-6 6 6 6 M17 6l6 6-6 6 M14 3l-4 18',
    arrow:'m9 5 7 7-7 7',
    back:'M20 12H4m6-6-6 6 6 6',
    close:'M5 5l14 14M5 19 19 5',
    idea:'M10 21h4 M9 17c0-3-4-3-4-8a7 7 0 1 1 14 0c0 5-4 5-4 8z',
    play:'M6 4v16l13-8z',
    pause:'M8 5v14 M16 5v14',
    more:'M5 12h.1 M12 12h.1 M19 12h.1'
  };
  window.stationIcon = name => `<svg aria-hidden="true" class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === 'more' ? 3 : 1.7}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
  for (const el of document.querySelectorAll('[data-icon]')) {
    el.insertAdjacentHTML('afterbegin',window.stationIcon(el.dataset.icon));
    if (!el.textContent.trim() && el.title) el.setAttribute('aria-label',el.title);
  }
})();

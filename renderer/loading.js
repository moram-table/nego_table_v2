// 로딩 화면: main.js 가 ?img=(gif 파일 주소) 로 넘겨준 로딩 배경을 띄우고, 출처를 오른쪽 아래에 표시
(function () {
  const params = new URLSearchParams(location.search);
  const src = params.get('img');
  const bg = document.getElementById('bg');
  const fallback = document.getElementById('fallback');

  // 그림이 실제로 화면에 뜨면 main.js 에 알림 → 그때부터 2초 동안 보여줌
  const shown = () => { if (window.api && window.api.loadingShown) window.api.loadingShown(); };

  if (src) {
    bg.onload = () => requestAnimationFrame(shown);
    bg.onerror = () => { bg.hidden = true; fallback.hidden = false; shown(); };
    bg.src = src;
    bg.hidden = false;
    document.getElementById('credit').textContent = (window.CREDITS && window.CREDITS.loading) || '';
  } else {
    fallback.hidden = false; // gif 가 없으면 기본 로딩 표시 (출처 글자도 숨김)
    shown();
  }
})();

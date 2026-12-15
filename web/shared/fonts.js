// 채팅·항목 글꼴 (방송인이 메뉴 [꾸미기 > 글꼴] 에서 고름 → 시청자 화면에도 같이 적용)
// 이름·버튼 같은 제목 글꼴(주아)은 그대로. 바뀌는 건 채팅, 항목 줄, 항목 선택 팝업, 안내 글
// scale: 글꼴마다 같은 크기라도 커 보이는 정도가 달라서 맞춰주는 배율 (동글은 작게 보여서 크게)
// 글꼴 파일은 web/fonts/ (모두 SIL OFL 1.1 무료 글꼴)
(function (root) {
  const FONTS = [
    { key: 'jua', label: '주아 (둥글고 귀여움)', family: '"Jua"', scale: 1 },
    { key: 'nanum-gothic', label: '나눔고딕 (깔끔함)', family: '"Nanum Gothic"', scale: 1 },
    { key: 'dongle', label: '동글 (아주 둥글)', family: '"Dongle"', scale: 1.5 },
    { key: 'gaegu', label: '개구 (손글씨)', family: '"Gaegu"', scale: 1.1 },
    { key: 'gowun-dodum', label: '고운돋움 (예전 글꼴)', family: '"Gowun Dodum"', scale: 1 },
  ];
  const DEFAULT = 'jua';

  const find = (key) => FONTS.find((f) => f.key === key);
  const isFontKey = (key) => Boolean(find(key));

  // 화면에 적용 (브라우저에서만)
  function applyFont(key) {
    const f = find(key) || find(DEFAULT);
    const s = document.documentElement.style;
    s.setProperty('--font-body', `${f.family}, "Malgun Gothic", sans-serif`);
    s.setProperty('--body-scale', String(f.scale));
    return f.key;
  }

  const api = { FONTS, DEFAULT, isFontKey, applyFont };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NegoFonts = api;
})(typeof self !== 'undefined' ? self : this);

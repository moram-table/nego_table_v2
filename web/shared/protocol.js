// 방송인 ↔ 시청자 사이에 주고받는 메시지 규칙 (방송인 프로그램과 시청자 웹이 같이 씀)
// 상대가 보낸 메시지는 여기서 검사한 뒤에만 사용한다.
(function (root, factory) {
  const P = factory();
  if (typeof module === 'object' && module.exports) module.exports = P;
  else root.NegoProtocol = P;
})(typeof self !== 'undefined' ? self : this, function () {
  const PROTO_VERSION = 1;
  const PEER_PREFIX = 'nego-table-v2-'; // PeerJS 아이디 = 이 글자 + 방 코드
  const CHAT_MAX = 200;                 // 채팅 한 번에 최대 글자 수
  const NAME_MAX = 40;
  const AUTH_MAX = 512;                 // 치지직 인증 코드/state 최대 길이
  const SIDES = ['top', 'bottom'];

  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const str = (v, max) => (typeof v === 'string' && v.length <= max ? v : '');

  // 랜덤 숫자 4자리 ('0000' ~ '9999')
  function makeRoomCode(rand = Math.random) {
    return String(Math.floor(rand() * 10000) % 10000).padStart(4, '0');
  }
  const isRoomCode = (s) => typeof s === 'string' && /^\d{4}$/.test(s);
  const peerIdFor = (code) => PEER_PREFIX + code;

  // 위(top) = 시청자 칸, 아래(bottom) = 방송인 칸
  function emptyState(bottomName = '') {
    return {
      names: { top: '', bottom: String(bottomName) },
      items: { top: [], bottom: [] },
      checks: { top: false, bottom: false },
    };
  }

  // 채팅 글: 제어문자 제거, 앞뒤 공백 제거, 최대 200자. 문자열이 아니면 ''
  function cleanChat(text) {
    if (typeof text !== 'string') return '';
    // eslint-disable-next-line no-control-regex
    return text
      .replace(/[\t\r\n]+/g, ' ')                       // 줄바꿈·탭은 띄어쓰기로
      .replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, '') // 나머지 제어문자·방향 바꾸는 문자 제거
      .replace(/ {2,}/g, ' ')
      .trim()
      .slice(0, CHAT_MAX);
  }

  function validState(s) {
    if (!isObj(s) || !isObj(s.names) || !isObj(s.items) || !isObj(s.checks)) return false;
    return SIDES.every((side) =>
      typeof s.names[side] === 'string' &&
      typeof s.checks[side] === 'boolean' &&
      Array.isArray(s.items[side]) &&
      s.items[side].every((it) => isObj(it) && typeof it.label === 'string' && Number.isInteger(it.count) && it.count > 0));
  }

  // 시청자 → 방송인
  function parseViewerMessage(m) {
    if (!isObj(m)) return null;
    if (m.type === 'hello') {
      return {
        type: 'hello',
        proto: Number.isInteger(m.proto) ? m.proto : 0,
        authCode: str(m.authCode, AUTH_MAX),
        authState: str(m.authState, AUTH_MAX),
        guest: m.guest === true,
      };
    }
    if (m.type === 'chat') {
      const text = cleanChat(m.text);
      return text ? { type: 'chat', text } : null;
    }
    return null;
  }

  // 방송인 → 시청자
  function parseHostMessage(m) {
    if (!isObj(m)) return null;
    switch (m.type) {
      case 'state':
        return validState(m.state) ? { type: 'state', state: m.state } : null;
      case 'welcome':
        return { type: 'welcome', name: str(m.name, NAME_MAX) };
      case 'reject':
        return { type: 'reject', reason: str(m.reason, CHAT_MAX) };
      case 'chat': {
        if (!['host', 'viewer', 'system'].includes(m.from)) return null;
        const text = cleanChat(m.text);
        if (!text) return null;
        return { type: 'chat', from: m.from, name: str(m.name, NAME_MAX), text, ts: Number(m.ts) || 0 };
      }
      default:
        return null;
    }
  }

  return {
    PROTO_VERSION, PEER_PREFIX, CHAT_MAX, NAME_MAX,
    makeRoomCode, isRoomCode, peerIdFor, emptyState, cleanChat,
    parseViewerMessage, parseHostMessage,
  };
});

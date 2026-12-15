// 방송인 ↔ 시청자 사이에 주고받는 메시지 규칙 (방송인 프로그램과 시청자 웹이 같이 씀)
// 상대가 보낸 메시지는 여기서 검사한 뒤에만 사용한다.
(function (root, factory) {
  const P = factory();
  if (typeof module === 'object' && module.exports) module.exports = P;
  else root.NegoProtocol = P;
})(typeof self !== 'undefined' ? self : this, function () {
  const PROTO_VERSION = 6; // 메시지 규칙이 바뀌면 올림 (예전 페이지는 새로고침 안내)
  const PEER_PREFIX = 'nego-table-v2-'; // PeerJS 아이디 = 이 글자 + 방 코드
  const CHAT_MAX = 200;                 // 채팅 한 번에 최대 글자 수
  const NAME_MAX = 40;
  const EMOTE_PER_MSG = 10;            // 채팅 한 번에 보낼 수 있는 이모티콘 수
  const EMOTE_CHUNK = 12000;            // 이모티콘 그림을 나눠 보내는 크기 (메시지 하나 16KB 미만)
  const WIRE_UNITS = 4000;              // 큰 메시지를 나눌 때 조각 하나의 글자 수 (한글 3바이트 → 12KB)
  const CUSTOM_MAX = 60;               // !추가 로 넣는 항목 이름 최대 글자 수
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
      confirm: null, // 확인 팝업: null = 닫힘, { top, bottom } = 열림 (true = [진행] 누름)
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

  const validConfirm = (c) => c === null || c === undefined ||
    (isObj(c) && typeof c.top === 'boolean' && typeof c.bottom === 'boolean');

  // 이모티콘 이름 = 파일 이름(확장자 뺀 것). 경로·공백·점 없이 40자까지
  const isEmoteName = (s) => typeof s === 'string' && /^[^\s\\/.:*?"<>|]{1,40}$/u.test(s);
  const validEmoteList = (a, max) => Array.isArray(a) && a.length <= max && a.every(isEmoteName);

  // ---------- 채팅 내용: 글자와 이모티콘을 순서대로 ----------
  // parts: [ '글자', { e: '이모티콘이름' }, '글자', … ]  (글자는 모두 합쳐 200자, 이모티콘 10개까지)
  const isEmotePart = (p) => isObj(p) && Object.keys(p).length === 1 && isEmoteName(p.e);
  const cleanPart = (t) => t
    .replace(/[\t\r\n]+/g, ' ')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '') // eslint-disable-line no-control-regex
    .replace(/ {2,}/g, ' ');

  // 받은 parts 를 정리 (빈 글자 빼기, 붙은 글자 합치기, 앞뒤 공백 정리, 200자 제한). 이상하면 null
  function normalizeParts(raw) {
    if (!Array.isArray(raw) || raw.length > 80) return null;
    const out = [];
    let emotes = 0;
    for (const p of raw) {
      if (typeof p === 'string') {
        if (p.length > 1000) return null;
        const t = cleanPart(p);
        if (!t) continue;
        const last = out.length - 1;
        if (last >= 0 && typeof out[last] === 'string') out[last] = (out[last] + t).replace(/ {2,}/g, ' ');
        else out.push(t);
      } else if (isEmotePart(p)) {
        emotes += 1;
        if (emotes > EMOTE_PER_MSG) return null;
        out.push({ e: p.e });
      } else {
        return null;
      }
    }
    if (typeof out[0] === 'string') out[0] = out[0].replace(/^ +/, '');
    const end = out.length - 1;
    if (end >= 0 && typeof out[end] === 'string') out[end] = out[end].replace(/ +$/, '');
    let left = CHAT_MAX;
    for (let i = 0; i < out.length; i += 1) {
      if (typeof out[i] !== 'string') continue;
      if (out[i].length > left) out[i] = out[i].slice(0, left);
      left -= out[i].length;
    }
    const result = out.filter((p) => p !== '');
    return result.length ? result : null;
  }

  // 글자로 바꾼 내용 (이모티콘은 [이름]) — 기록·알림용
  const chatPlainText = (parts) => parts.map((p) => (typeof p === 'string' ? p : `[${p.e}]`)).join('');
  // 글자만 있으면 그 글자, 이모티콘이 섞여 있으면 null — '!추가' 같은 명령 확인용
  const chatOnlyText = (parts) => (parts.every((p) => typeof p === 'string') ? parts.join('') : null);

  // PeerJS(JSON 방식)는 메시지 하나가 약 16KB 를 넘으면 보내지 못하고 연결 오류를 냄
  // → 큰 메시지는 { type:'wire', id, i, n, data } 조각으로 나눠 보내고 받는 쪽에서 합침 (net.js 가 사용)
  let wireSeq = 0;
  function wireSplit(msg, units = WIRE_UNITS) {
    const json = JSON.stringify(msg);
    if (json.length <= units) return [msg];
    const pieces = [];
    let at = 0;
    while (at < json.length) {
      let end = Math.min(json.length, at + units);
      const code = json.charCodeAt(end - 1);
      if (end < json.length && code >= 0xd800 && code <= 0xdbff) end -= 1; // 이모지 같은 글자를 반으로 자르지 않게
      pieces.push(json.slice(at, end));
      at = end;
    }
    wireSeq += 1;
    const id = `${Date.now().toString(36)}${wireSeq}`;
    return pieces.map((data, i) => ({ type: 'wire', id, i, n: pieces.length, data }));
  }

  function wireJoiner() {
    const pending = new Map();
    return {
      add(p) {
        if (!isObj(p) || typeof p.id !== 'string' || p.id.length > 40 || typeof p.data !== 'string') return null;
        if (!Number.isInteger(p.n) || !Number.isInteger(p.i) || p.n < 1 || p.n > 2000 || p.i < 0 || p.i >= p.n) return null;
        let e = pending.get(p.id);
        if (!e) {
          if (pending.size > 20) pending.clear(); // 완성 안 되는 조각이 쌓이지 않게
          e = { n: p.n, parts: new Array(p.n), got: 0 };
          pending.set(p.id, e);
        }
        if (e.n !== p.n) return null;
        if (e.parts[p.i] === undefined) { e.parts[p.i] = p.data; e.got += 1; }
        if (e.got < e.n) return null;
        pending.delete(p.id);
        try { return JSON.parse(e.parts.join('')); } catch { return null; }
      },
    };
  }

  // 이모티콘 그림(data URL)을 여러 메시지로 나눔
  function splitEmote(name, src, size = EMOTE_CHUNK) {
    const n = Math.max(1, Math.ceil(src.length / size));
    return Array.from({ length: n }, (_, i) => ({ type: 'emote', name, i, n, data: src.slice(i * size, (i + 1) * size) }));
  }

  // 나눠 받은 조각을 모아 { name, src } 로 돌려줌 (다 모이기 전에는 null)
  function emoteAssembler() {
    const pending = new Map();
    return {
      add(part) {
        let p = pending.get(part.name);
        if (!p || p.n !== part.n) { p = { n: part.n, parts: new Array(part.n), got: 0 }; pending.set(part.name, p); }
        if (p.parts[part.i] === undefined) { p.parts[part.i] = part.data; p.got += 1; }
        if (p.got < p.n) return null;
        pending.delete(part.name);
        const src = p.parts.join('');
        return /^data:image\/(png|gif|jpeg|webp);base64,[A-Za-z0-9+/=]*$/.test(src) ? { name: part.name, src } : null;
      },
    };
  }

  function validState(s) {
    if (!isObj(s) || !isObj(s.names) || !isObj(s.items) || !isObj(s.checks)) return false;
    if (!validConfirm(s.confirm)) return false;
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
      const parts = normalizeParts(m.parts);
      return parts ? { type: 'chat', parts } : null;
    }
    if (m.type === 'act') return parseAction(m);
    return null;
  }

  // 버튼 동작 (시청자가 보낸 것도, 방송인이 누른 것도 같은 모양)
  //   add {label}  : [추가] 팝업에서 항목 고름
  //   count {index, delta:±1} : 내 칸 항목 개수 조절 (0 이 되면 삭제)
  //   nudge : [+]  너도 추가해줘 (초록 깜빡임)
  //   reject : [X] 거래 안 함 (빨간 깜빡임, 양쪽 체크 해제)
  //   check : [체크] 켜기/끄기
  //   confirm {yes} : 확인 팝업에서 [진행]/[거절]
  //   menu : [추가] 팝업에 쓸 항목 목록 요청 (시청자만)
  //   clear : 내 칸 전체 삭제
  //   custom {label} : 채팅 명령 '!추가 내용' (목록에 없는 항목을 일회성으로 추가). 방송인 프로그램이 채팅에서 꺼내 씀
  function parseAction(m) {
    switch (m.op) {
      case 'add': {
        const label = str(m.label, CHAT_MAX);
        return label ? { type: 'act', op: 'add', label } : null;
      }
      case 'count':
        if (!Number.isInteger(m.index) || m.index < 0 || (m.delta !== 1 && m.delta !== -1)) return null;
        return { type: 'act', op: 'count', index: m.index, delta: m.delta };
      case 'confirm':
        return typeof m.yes === 'boolean' ? { type: 'act', op: 'confirm', yes: m.yes } : null;
      case 'nudge': case 'reject': case 'check': case 'menu': case 'clear':
        return { type: 'act', op: m.op };
      default:
        return null;
    }
  }

  // 채팅 명령: '!추가 할모람20분' → { op: 'custom', label: '할모람20분' } / 명령이 아니면 null
  function parseChatCommand(text) {
    const m = /^!추가\s+(.+)$/.exec(cleanChat(text));
    if (!m) return null;
    const label = m[1].trim().slice(0, CUSTOM_MAX);
    return label ? { op: 'custom', label } : null;
  }

  // 버튼 하나를 처리한 새 상태를 돌려줌 (원래 state 는 그대로)
  // side: 누른 쪽 ('top' 시청자 / 'bottom' 방송인), labels: [추가] 로 고를 수 있는 항목 이름 Set
  // 결과: { state, changed, effects: [{ flash: 'green'|'red' } | { save: true }] }
  function applyAction(state, side, a, labels) {
    const st = JSON.parse(JSON.stringify(state));
    if (st.confirm === undefined) st.confirm = null;
    const other = side === 'top' ? 'bottom' : 'top';
    const same = { state, changed: false, effects: [] };
    const done = (effects = []) => ({ state: st, changed: true, effects });
    const uncheckAll = () => { st.checks.top = false; st.checks.bottom = false; };
    const list = st.items[side];

    switch (a.op) {
      case 'add':
      case 'custom': {
        if (a.op === 'add' && (!labels || !labels.has(a.label))) return same;
        if (a.op === 'custom') a = { ...a, label: cleanChat(a.label).slice(0, CUSTOM_MAX) };
        if (st.confirm || !a.label) return same;
        const found = list.find((it) => it.label === a.label);
        if (found) found.count += 1;
        else list.push({ label: a.label, count: 1 });
        uncheckAll(); // 조건이 바뀌었으니 다시 확인 받기
        return done();
      }
      case 'count': {
        if (st.confirm || !list[a.index]) return same;
        list[a.index].count += a.delta;
        if (list[a.index].count <= 0) list.splice(a.index, 1);
        uncheckAll();
        return done();
      }
      case 'clear':
        if (st.confirm || !list.length) return same;
        st.items[side] = [];
        uncheckAll();
        return done();
      case 'nudge':
        return { state, changed: false, effects: [{ flash: 'green' }] };
      case 'reject':
        uncheckAll();
        st.confirm = null;
        return done([{ flash: 'red' }]);
      case 'check':
        if (st.confirm) return same;
        st.checks[side] = !st.checks[side];
        if (st.checks[side] && st.checks[other]) st.confirm = { top: false, bottom: false };
        return done();
      case 'confirm': {
        if (!st.confirm) return same;
        if (!a.yes) {
          st.confirm = null;
          st.checks[side] = false;
          return done();
        }
        st.confirm[side] = true;
        if (st.confirm.top && st.confirm.bottom) {
          st.confirm = null; // 저장 이미지에는 팝업 없이, 체크는 켜진 채로
          return done([{ save: true }]);
        }
        return done();
      }
      default:
        return same;
    }
  }

  function validMenu(c) {
    return Array.isArray(c) && c.length <= 100 && c.every((cat) =>
      isObj(cat) && typeof cat.label === 'string' && Array.isArray(cat.items) &&
      cat.items.length <= 500 && cat.items.every((it) => typeof it === 'string'));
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
      case 'look': // 방송인이 고른 채팅·항목 글꼴 (shared/fonts.js 의 key)
        return typeof m.font === 'string' && /^[a-z0-9-]{1,30}$/.test(m.font) ? { type: 'look', font: m.font } : null;
      case 'flash':
        return m.color === 'green' || m.color === 'red' ? { type: 'flash', color: m.color } : null;
      case 'menu':
        return validMenu(m.categories)
          ? { type: 'menu', categories: m.categories.map((c) => ({ label: c.label, items: c.items })) }
          : null;
      case 'saved':
        return { type: 'saved', ok: m.ok === true, text: str(m.text, CHAT_MAX) };
      case 'chat': {
        if (!['host', 'viewer', 'system'].includes(m.from)) return null;
        const parts = normalizeParts(m.parts);
        if (!parts) return null;
        return { type: 'chat', from: m.from, name: str(m.name, NAME_MAX), parts, ts: Number(m.ts) || 0 };
      }
      case 'emotes': // 쓸 수 있는 이모티콘 이름 목록 (그림은 'emote' 조각으로 따로 옴)
        return validEmoteList(m.names, 300) ? { type: 'emotes', names: m.names.slice() } : null;
      case 'emote': {
        const okIdx = Number.isInteger(m.i) && Number.isInteger(m.n) && m.n >= 1 && m.n <= 400 && m.i >= 0 && m.i < m.n;
        if (!isEmoteName(m.name) || !okIdx || typeof m.data !== 'string' || m.data.length > EMOTE_CHUNK) return null;
        const okData = m.i === 0
          ? /^data:image\/(png|gif|jpeg|webp);base64,[A-Za-z0-9+/=]*$/.test(m.data)
          : /^[A-Za-z0-9+/=]*$/.test(m.data);
        return okData ? { type: 'emote', name: m.name, i: m.i, n: m.n, data: m.data } : null;
      }
      default:
        return null;
    }
  }

  return {
    PROTO_VERSION, PEER_PREFIX, CHAT_MAX, NAME_MAX, CUSTOM_MAX, EMOTE_PER_MSG, parseChatCommand,
    isEmoteName, splitEmote, emoteAssembler, wireSplit, wireJoiner,
    normalizeParts, chatPlainText, chatOnlyText,
    makeRoomCode, isRoomCode, peerIdFor, emptyState, cleanChat,
    parseViewerMessage, parseHostMessage, applyAction,
  };
});

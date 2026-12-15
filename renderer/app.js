// 방송인 화면 로직 (v2)
// window.api 는 preload.js 가 제공. 브라우저로 직접 열었을 때(미리보기·테스트)를 위한 대체 기능 포함.
//   브라우저 미리보기에서는 ?peer=localhost:9000 으로 내 PC 의 PeerJS 서버를 쓸 수 있음
const bridge = window.api || {
  loadData: async () => ({
    config: {
      topPlaceholder: 'OOO',
      bottomName: '이게모람',
      chzzk: { allowGuest: true },
      peer: window.NegoNet.peerOptionsFrom(location.search),
    },
    categories: [
      { label: '심판', file: 'judge.json', items: ['융화재료 200개 역훈지주기', '융화재료 100개 역훈지주기'] },
      { label: '로아', file: 'loa.json', items: ['생기 2.1 (도약여부 톱톱단픽)', '생기 1.2만 (도약여부 톱톱단픽)'] },
    ],
  }),
  saveData: async () => ({ ok: true }),
  saveCapture: async (rect, name, log) => ({ file: `(미리보기) ${name}.png`, logFile: log ? `(미리보기) ${name}.txt` : null }),
  loadImages: async () => ({ cancel: null, confirm: null, background: null }),
  chzzkProfile: async () => ({ ok: true, name: '미리보기시청자' }),
  onFont: () => {},
  loadEmotes: async () => ({ dir: '(브라우저 미리보기)', missing: false, emotes: previewEmotes(), skipped: [] }),
  onEditItems: () => {},
  onReloadImages: () => {},
  onToast: () => {},
  onAbout: () => {},
  getAppInfo: async () => ({ name: 'nego_table', version: '' }),
};

// 브라우저 미리보기용 가짜 이모티콘 (색 동그라미 + 나눠 보내기 확인용 큰 그림 하나)
function previewEmotes() {
  const make = (color, size, noise) => {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d');
    if (noise) {
      const d = g.createImageData(size, size);
      for (let i = 0; i < d.data.length; i += 1) d.data[i] = (i % 4 === 3) ? 255 : Math.floor(Math.random() * 256);
      g.putImageData(d, 0, 0);
    }
    g.fillStyle = color;
    g.beginPath(); g.arc(size / 2, size / 2, size / 3, 0, Math.PI * 2); g.fill();
    return c.toDataURL('image/png');
  };
  return [
    { name: '뺙', src: make('#e5a04b', 64) },
    { name: '초코우유', src: make('#7b4a2a', 64) },
    { name: '큰그림', src: make('#3d7fb0', 200, true) },
  ];
}

const P = window.NegoProtocol;
const HELLO_TIMEOUT_MS = 15000;      // 들어온 뒤 이 시간 안에 로그인 확인이 안 되면 내보냄
const CHAT_BURST = { count: 6, ms: 4000 }; // 시청자 채팅 도배 막기: 4초에 6개까지
const ACT_BURST = { count: 12, ms: 4000 }; // 시청자 버튼 연타 막기: 4초에 12번까지

// ---------- 상태 ----------
let config = {};
let state = P.emptyState('');  // 위 = 시청자 칸, 아래 = 방송인 칸 (방송인 프로그램이 기준)
const net = {
  room: null,      // 열린 방 (NegoNet.openRoom 결과)
  viewer: null,    // 들어온 시청자 연결 (1명만)
  ready: false,    // 시청자 치지직 확인까지 끝났는지
  helloTimer: null,
  chatTimes: [],
  actTimes: [],
};

const $ = (sel) => document.querySelector(sel);
let board;
let chat;
let picker;
let confirmBox;
// 협상 확정 때 같이 저장할 채팅 기록 (새 시청자가 들어오면 비움)
let chatLog = [];
// 채팅·항목 글꼴 (메뉴 [꾸미기 > 글꼴], shared/fonts.js)
let font = NegoFonts.DEFAULT;
// 채팅 이모티콘 (data/img/icon 의 gif·png). [{ name, src }]
let emotes = [];

// 채팅창에 표시 + 기록
// msg: { from, name, parts } (안내 글은 text 로 줘도 됨)
function showChat(msg) {
  const parts = msg.parts || [msg.text || ''];
  chat.add({ ...msg, parts });
  chatLog.push({ from: msg.from, name: msg.name || '', parts, ts: msg.ts || Date.now() });
}

// ---------- 이모티콘 ----------
async function loadEmotes() {
  let r;
  try {
    r = await bridge.loadEmotes();
  } catch (err) {
    console.error(err);
    r = { dir: '', missing: true, emotes: [], skipped: [] };
  }
  emotes = r.emotes || [];
  // 😀 를 누르면 보이는 안내: 비었으면 읽은 폴더 위치, 건너뛴 파일이 있으면 이유
  const lines = [];
  if (!emotes.length) {
    lines.push(r.missing ? '이모티콘 폴더가 없어요.' : '이 폴더에 이모티콘(gif·png)이 없어요.');
    lines.push(r.dir);
    lines.push('파일을 넣고 메뉴 [꾸미기 > 이미지·테마 다시 불러오기]');
  }
  if (r.skipped && r.skipped.length) {
    lines.push(`건너뛴 파일 ${r.skipped.length}개:`);
    r.skipped.forEach((x) => lines.push(`· ${x.file} — ${x.why}`));
    toast(`이모티콘 ${r.skipped.length}개를 건너뛰었어요 (😀 에서 확인)`);
  }
  chat.setEmotes(emotes.map((e) => e.name), lines.join('\n'));
  emotes.forEach((e) => chat.setEmoteImage(e.name, e.src));
}

// 아는 이모티콘만 남김
// 채팅 내용에서 모르는 이모티콘은 빼고 다시 정리 (비면 null)
const keepKnownEmotes = (parts) => P.normalizeParts(parts.filter((p) => typeof p === 'string' || emotes.some((e) => e.name === p.e)));

// 글자만 있는 '!추가 내용' 이면 명령, 아니면 null
function chatCommand(parts) {
  const text = P.chatOnlyText(parts);
  return text === null ? null : P.parseChatCommand(text);
}

// 시청자에게 이모티콘 목록 + 그림을 보냄 (그림은 잘게 나눠서, 연결이 멈추지 않게 조금씩)
async function sendEmotesToViewer(conn) {
  if (!net.room || net.viewer !== conn) return;
  net.room.send(conn, { type: 'emotes', names: emotes.map((e) => e.name) });
  for (const e of emotes) {
    for (const part of P.splitEmote(e.name, e.src)) {
      if (net.viewer !== conn) return; // 나갔으면 그만
      net.room.send(conn, part);
    }
    await new Promise((r) => setTimeout(r, 0)); // eslint-disable-line no-await-in-loop
  }
}

// ---------- 초기화 ----------
async function init() {
  const data = await bridge.loadData();
  config = data.config || {};
  applyTheme(config.theme || {});
  font = NegoFonts.applyFont((config.theme || {}).font);
  state = P.emptyState(config.bottomName || '');

  board = NegoBoard.create($('#board'), {
    mySide: 'bottom',
    placeholder: config.topPlaceholder || 'OOO',
    onButton: onHostButton,
    onCount: (side, index, delta) => queueAction('bottom', { op: 'count', index, delta }),
    onClear: () => queueAction('bottom', { op: 'clear' }),
  });
  picker = NegoPicker.create({ onPick: (label) => queueAction('bottom', { op: 'add', label }) });
  confirmBox = NegoConfirm.create({
    mySide: 'bottom',
    onAnswer: (yes) => queueAction('bottom', { op: 'confirm', yes }),
  });
  chat = NegoChat.create($('#chat'), {
    onSend: sendHostChat, // '!추가 내용' 은 채팅 대신 내 칸에 항목 추가
    emptyText: '시청자가 들어오면 여기서 채팅해요',
    placeholder: '메시지 (!추가 ○○ 로 항목 추가)',
  });

  $('#openServer').addEventListener('click', openServer);
  $('#closeServer').addEventListener('click', () => closeServer());
  // 코드는 방송 화면에 그대로 보이지 않게 흐리게 시작. 누르면 보이기/숨기기
  $('#roomCode').addEventListener('click', () => $('#roomCode').classList.toggle('hide-code'));

  initEditor();
  bridge.onEditItems(openEditor);
  bridge.onToast(toast);
  bridge.onFont((key) => {
    font = NegoFonts.applyFont(key);
    sendViewer({ type: 'look', font });
  });
  bridge.onAbout(openAbout);
  $('#aboutModal').addEventListener('click', (e) => {
    if (e.target.id === 'aboutModal' || e.target.closest('[data-close]')) closeAbout();
  });
  bridge.onReloadImages(async () => {
    applyTheme((await bridge.loadData()).config.theme || {});
    await applyImages();
    await loadEmotes();
    if (viewerOn()) sendEmotesToViewer(net.viewer);
    toast('이미지·이모티콘·테마를 다시 불러왔어요');
  });
  await applyImages();
  await loadEmotes();

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (confirmBox.isOpen()) queueAction('bottom', { op: 'confirm', yes: false }); // Esc = 거절
    picker.close(); closeEditor(); closeAbout();
  });
  window.addEventListener('beforeunload', () => { if (net.room) net.room.close(); });

  render();
}

// 화면을 다시 그리고, 시청자에게도 같은 상태를 보냄
function render() {
  board.render(state);
  if (state.confirm) confirmBox.setNote(`저장 폴더 / ${saveFolderName()} / ${saveBaseName()}.png (+ 채팅 기록 .txt)`);
  confirmBox.render(state);
  sendViewer({ type: 'state', state });
}

const viewerOn = () => Boolean(net.room && net.viewer && net.ready);
function sendViewer(msg) { if (viewerOn()) net.room.send(net.viewer, msg); }

// ---------- 버튼 ----------
// 방송인 버튼도 시청자 버튼도 모두 여기서 차례대로 처리 (P.applyAction 규칙)
let actionQueue = Promise.resolve();
function queueAction(side, a) {
  actionQueue = actionQueue.then(() => doAction(side, a)).catch((err) => {
    console.error(err);
    toast('처리 중 오류: ' + err.message);
  });
  return actionQueue;
}

// [추가] 팝업에 나오는 항목 (팝업을 열 때마다 파일을 새로 읽음)
async function loadMenu() {
  const { categories } = await bridge.loadData();
  return (categories || []).map((c) => ({ label: String(c.label), items: (c.items || []).map(String) }));
}

async function doAction(side, a) {
  let labels = null;
  if (a.op === 'add') labels = new Set((await loadMenu()).flatMap((c) => c.items));
  const r = P.applyAction(state, side, a, labels);
  if (r.changed) {
    state = r.state;
    render();
  }
  for (const e of r.effects) {
    if (e.flash) {
      board.flash(e.flash);
      sendViewer({ type: 'flash', color: e.flash });
    }
    if (e.save) await saveDeal(); // eslint-disable-line no-await-in-loop
  }
}

async function onHostButton(side, kind) {
  if (side !== 'bottom') return;
  if (kind === 'add') picker.open(await loadMenu());
  else if (kind === 'plus') queueAction('bottom', { op: 'nudge' });
  else if (kind === 'x') queueAction('bottom', { op: 'reject' });
  else if (kind === 'check') queueAction('bottom', { op: 'check' });
}

// ---------- 서버 (방) ----------
function setStatus(text, ok = false) {
  $('#connStatus').textContent = text;
  $('#connStatus').classList.toggle('ok', ok);
}

function systemChat(text) {
  const msg = { type: 'chat', from: 'system', name: '', parts: [text], ts: Date.now() };
  showChat(msg);
  if (net.room && net.viewer && net.ready) net.room.send(net.viewer, msg);
}

async function openServer() {
  if (net.room) return;
  $('#openServer').disabled = true;
  setStatus('서버 여는 중…');
  try {
    net.room = await NegoNet.openRoom({
      peerOptions: config.peer || {},
      onConnect: onViewerConnect,
      onMessage: onViewerMessage,
      onLeave: onViewerLeave,
      onProblem: (text) => toast(text),
    });
  } catch (err) {
    console.error(err);
    setStatus('서버를 열지 못했어요');
    toast(err.message);
    $('#openServer').disabled = false;
    return;
  }
  $('#roomCode').textContent = net.room.code;
  $('#roomCode').classList.add('hide-code');
  $('#roomCode').hidden = false;
  $('#openServer').hidden = true;
  $('#openServer').disabled = false;
  $('#closeServer').hidden = false;
  setStatus('시청자를 기다리는 중 (코드를 눌러서 보기)');
}

function closeServer(quiet = false) {
  if (!net.room) return;
  net.room.close();
  net.room = null;
  clearTimeout(net.helloTimer);
  const hadViewer = net.ready;
  net.viewer = null;
  net.ready = false;
  clearViewerSide();
  render();
  $('#roomCode').hidden = true;
  $('#openServer').hidden = false;
  $('#closeServer').hidden = true;
  setStatus('서버가 닫혀 있어요');
  if (hadViewer && !quiet) showChat({ from: 'system', text: '서버를 닫았어요' });
}

// 시청자가 나가면 시청자 칸(이름·항목)을 비우고 체크·확인 팝업도 풀기
function clearViewerSide() {
  state.names.top = '';
  state.items.top = [];
  state.checks = { top: false, bottom: false };
  state.confirm = null;
}

function rejectViewer(conn, reason) {
  net.room.kick(conn, { type: 'reject', reason });
}

function onViewerConnect(conn) {
  if (net.viewer) {
    rejectViewer(conn, '이미 다른 시청자가 들어와 있어요');
    return;
  }
  net.viewer = conn;
  net.ready = false;
  net.chatTimes = [];
  net.actTimes = [];
  setStatus('시청자 확인 중…');
  clearTimeout(net.helloTimer);
  net.helloTimer = setTimeout(() => {
    if (net.viewer === conn && !net.ready) rejectViewer(conn, '로그인 확인 시간이 지났어요. 다시 접속하세요');
  }, HELLO_TIMEOUT_MS);
}

async function onViewerMessage(conn, data) {
  if (conn !== net.viewer) return;
  const m = P.parseViewerMessage(data);
  if (!m) return;

  if (m.type === 'hello') {
    if (net.ready) return;
    if (m.proto !== P.PROTO_VERSION) {
      rejectViewer(conn, '방송인 프로그램과 버전이 달라요. 페이지를 새로고침하세요');
      return;
    }
    let name;
    if (m.guest) {
      if (!(config.chzzk && config.chzzk.allowGuest)) {
        rejectViewer(conn, '치지직 로그인이 필요해요');
        return;
      }
      name = '게스트';
    } else {
      const res = await bridge.chzzkProfile(m.authCode, m.authState);
      if (!res.ok) {
        toast(`시청자 로그인 확인 실패: ${res.error}`);
        if (net.viewer === conn) rejectViewer(conn, '치지직 로그인 확인에 실패했어요. 다시 로그인해 주세요');
        return;
      }
      name = res.name;
    }
    if (net.viewer !== conn) return; // 확인하는 사이에 나감
    clearTimeout(net.helloTimer);
    net.ready = true;
    state.names.top = name.slice(0, P.NAME_MAX);
    net.room.send(conn, { type: 'welcome', name: state.names.top });
    render(); // 상태도 같이 보냄
    setStatus(`접속 중: ${state.names.top}`, true);
    // 새 사람이 들어오면 이전 채팅은 지우고 새로 시작
    chat.clear();
    chatLog = [];
    systemChat(`${state.names.top} 님이 들어왔어요`);
    net.room.send(conn, { type: 'look', font });
    sendEmotesToViewer(conn);
    return;
  }

  if (m.type === 'act' && net.ready) {
    const now = Date.now();
    net.actTimes = net.actTimes.filter((t) => now - t < ACT_BURST.ms);
    if (net.actTimes.length >= ACT_BURST.count) return; // 연타는 버림
    net.actTimes.push(now);
    if (m.op === 'menu') net.room.send(conn, { type: 'menu', categories: await loadMenu() });
    else queueAction('top', m);
    return;
  }

  if (m.type === 'chat' && net.ready) {
    const now = Date.now();
    net.chatTimes = net.chatTimes.filter((t) => now - t < CHAT_BURST.ms);
    if (net.chatTimes.length >= CHAT_BURST.count) return; // 도배는 버림
    net.chatTimes.push(now);
    const cmd = chatCommand(m.parts);
    if (cmd) { runChatCommand('top', cmd); return; }
    const parts = keepKnownEmotes(m.parts);
    if (!parts) return;
    const msg = { type: 'chat', from: 'viewer', name: state.names.top, parts, ts: now };
    showChat(msg);
    net.room.send(conn, msg); // 시청자 화면에도 확정된 메시지로 표시
  }
}

function onViewerLeave(conn) {
  if (conn !== net.viewer) return;
  clearTimeout(net.helloTimer);
  const name = state.names.top;
  const wasReady = net.ready;
  net.viewer = null;
  net.ready = false;
  clearViewerSide();
  render();
  if (net.room) setStatus('시청자를 기다리는 중 (코드를 눌러서 보기)');
  if (wasReady) showChat({ from: 'system', text: `${name} 님이 나갔어요` });
}

// 채팅 명령 '!추가 내용' → 그 사람 칸에 일회성 항목 추가 (목록 파일에는 저장 안 함)
async function runChatCommand(side, cmd) {
  const before = state;
  await queueAction(side, cmd);
  if (state === before) {
    if (side === 'bottom') toast('지금은 추가할 수 없어요 (확정 팝업 중)');
    return;
  }
  const who = state.names[side] || (side === 'top' ? '시청자' : '방송인');
  systemChat(`${who} 님이 '${cmd.label}' 추가`);
}

function sendHostChat(rawParts) {
  const cmd = chatCommand(rawParts);
  if (cmd) { runChatCommand('bottom', cmd); return; } // 시청자가 없어도 쓸 수 있음
  if (!net.ready) { toast('시청자가 들어오면 채팅할 수 있어요 (!추가 는 지금도 가능)'); return; }
  const parts = keepKnownEmotes(rawParts);
  if (!parts) return;
  const msg = { type: 'chat', from: 'host', name: state.names.bottom || '방송인', parts, ts: Date.now() };
  showChat({ ...msg, mine: true });
  net.room.send(net.viewer, msg);
}

// ---------- 항목 변경 팝업 ----------
// 저장 전까지는 draft 에서만 수정하고, [저장]을 눌러야 파일에 반영된다.
const editor = { draft: [], selected: 0 };

function initEditor() {
  $('#editorModal').addEventListener('click', (e) => {
    if (e.target.id === 'editorModal' || e.target.closest('[data-close]')) closeEditor();
  });
  $('#editCancel').addEventListener('click', closeEditor);
  $('#editSave').addEventListener('click', saveEditor);

  $('#catAdd').addEventListener('click', () => {
    editor.draft.push({ label: '새 카테고리', file: null, items: [] });
    editor.selected = editor.draft.length - 1;
    renderEditor();
    $('#catName').select();
  });
  $('#catDelete').addEventListener('click', () => {
    const cat = editor.draft[editor.selected];
    if (!cat) return;
    if (!window.confirm(`'${cat.label}' 카테고리를 삭제할까요?`)) return;
    editor.draft.splice(editor.selected, 1);
    editor.selected = Math.max(0, editor.selected - 1);
    renderEditor();
  });
  $('#catName').addEventListener('input', (e) => {
    const cat = editor.draft[editor.selected];
    if (!cat) return;
    cat.label = e.target.value;
    const btn = $('#catList').children[editor.selected];
    if (btn) btn.textContent = cat.label || '(이름 없음)';
  });
  $('#itemAdd').addEventListener('click', () => {
    const cat = editor.draft[editor.selected];
    if (!cat) return;
    cat.items.push('');
    renderEditor();
    const inputs = $('#itemList').querySelectorAll('input');
    inputs[inputs.length - 1].focus();
  });
}

async function openEditor() {
  picker.close();
  const { categories } = await bridge.loadData();
  editor.draft = categories.map((c) => ({ label: c.label, file: c.file, items: [...c.items] }));
  editor.selected = 0;
  renderEditor();
  $('#editorModal').hidden = false;
}

function closeEditor() {
  $('#editorModal').hidden = true;
}

function renderEditor() {
  const catList = $('#catList');
  catList.innerHTML = '';
  editor.draft.forEach((cat, i) => {
    const btn = document.createElement('button');
    btn.className = 'cat-item' + (i === editor.selected ? ' active' : '');
    btn.textContent = cat.label || '(이름 없음)';
    btn.addEventListener('click', () => { editor.selected = i; renderEditor(); });
    catList.append(btn);
  });

  const cat = editor.draft[editor.selected];
  const hasCat = Boolean(cat);
  $('#catName').disabled = !hasCat;
  $('#catDelete').disabled = !hasCat;
  $('#itemAdd').disabled = !hasCat;
  $('#catName').value = hasCat ? cat.label : '';

  const list = $('#itemList');
  list.innerHTML = '';
  if (!hasCat) {
    list.innerHTML = '<div class="acc-empty">카테고리를 추가하세요</div>';
    return;
  }
  cat.items.forEach((text, i) => {
    const row = document.createElement('div');
    row.className = 'edit-row';

    const input = document.createElement('input');
    input.type = 'text';
    input.value = text;
    input.spellcheck = false;
    input.placeholder = '항목 내용';
    input.addEventListener('input', (e) => { cat.items[i] = e.target.value; });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('#itemAdd').click();
    });

    const mk = (label, title, fn, disabled) => {
      const b = document.createElement('button');
      b.className = 'icon-btn';
      b.textContent = label;
      b.title = title;
      b.disabled = Boolean(disabled);
      b.addEventListener('click', fn);
      return b;
    };
    const move = (to) => {
      [cat.items[i], cat.items[to]] = [cat.items[to], cat.items[i]];
      renderEditor();
    };

    row.append(
      input,
      mk('↑', '위로', () => move(i - 1), i === 0),
      mk('↓', '아래로', () => move(i + 1), i === cat.items.length - 1),
      mk('×', '삭제', () => { cat.items.splice(i, 1); renderEditor(); }),
    );
    list.append(row);
  });
}

async function saveEditor() {
  try {
    await bridge.saveData(editor.draft);
    closeEditor();
    toast('항목을 저장했어요');
  } catch (err) {
    console.error(err);
    toast('저장 실패: ' + err.message);
  }
}

// ---------- 정보 (출처) ----------
async function openAbout() {
  const info = await bridge.getAppInfo();
  const credits = window.CREDITS || { images: [], fonts: [] };
  $('#aboutName').textContent = info.name;
  $('#aboutVersion').textContent = info.version ? `v${info.version}` : '';

  const fill = (sel, rows, toParts) => {
    const ul = $(sel);
    ul.innerHTML = '';
    rows.forEach((row) => {
      const [title, detail, by] = toParts(row);
      const li = document.createElement('li');
      const left = document.createElement('div');
      const t = document.createElement('b');
      t.textContent = title;
      left.append(t);
      if (detail) {
        const d = document.createElement('small');
        d.textContent = detail;
        left.append(d);
      }
      const right = document.createElement('span');
      right.className = 'by';
      right.textContent = by;
      li.append(left, right);
      ul.append(li);
    });
  };
  const images = credits.images || [];
  const fonts = credits.fonts || [];
  fill('#aboutImages', images, (r) => [r.what, r.detail, r.by]);
  fill('#aboutFonts', fonts, (r) => [r.name, r.detail, r.by]);
  // 목록이 비어 있으면 제목도 숨김
  $('#aboutImagesTitle').hidden = images.length === 0;
  $('#aboutFontsTitle').hidden = fonts.length === 0;
  $('#aboutModal').hidden = false;
}

function closeAbout() {
  $('#aboutModal').hidden = true;
}

// ---------- 꾸미기 ----------
// config.json 의 theme: { panelOpacity: 0~1 (표 불투명도), blur: 배경 흐림(px) }
function applyTheme(theme) {
  const root = document.documentElement.style;
  const op = Number(theme.panelOpacity);
  if (Number.isFinite(op)) root.setProperty('--panel-opacity', Math.min(1, Math.max(0.15, op)));
  const blur = Number(theme.blur);
  if (Number.isFinite(blur)) root.setProperty('--blur', `${Math.min(30, Math.max(0, blur))}px`);
}

// 꾸미기 이미지 (data/img)
// 때려쳐.gif → [취소] 버튼 안, 초우마이.gif → [확정] 버튼 안, background.* → 배경.
// gif 는 평소엔 첫 장면으로 멈춰 있다가, 버튼에 마우스를 올리면 처음부터 움직인다.
// 파일이 없으면 그 자리는 숨김.
async function applyImages() {
  const imgs = await bridge.loadImages();

  // [GIF 버튼] 확정 팝업 버튼 안 이모티콘 (지금은 꺼져 있음)
  // 켜는 법: data/img 에 때려쳐.gif, 초우마이.gif 를 넣고
  //          아래 4줄 주석만 풀면 됨 (<img> 자리는 web/shared/confirm.js 에 이미 있음)
  // 파일 이름을 바꾸고 싶으면 main.js 의 IMAGES 에서 바꾸면 됨
  // await Promise.all([
  //   setupButtonGif('#confirmNo', '#gifCancel', imgs.cancel),     // 취소 버튼 ← 때려쳐.gif
  //   setupButtonGif('#confirmYes', '#gifConfirm', imgs.confirm),  // 확정 버튼 ← 초우마이.gif
  // ]);

  document.body.style.backgroundImage = imgs.background ? `url("${imgs.background}")` : '';
  document.body.classList.toggle('has-bg', Boolean(imgs.background));
}

const gifState = new Map(); // 버튼 selector -> { still, blob, url }

async function setupButtonGif(btnSel, imgSel, dataUrl) {
  const btn = $(btnSel);
  const img = $(imgSel);
  const prev = gifState.get(btnSel);
  if (prev && prev.url) URL.revokeObjectURL(prev.url);

  if (!dataUrl) {
    gifState.delete(btnSel);
    img.removeAttribute('src');
    img.hidden = true;
    return;
  }

  // 첫 장면을 정지 이미지로 만들기
  const still = await new Promise((resolve) => {
    const probe = new Image();
    probe.onload = () => {
      const c = document.createElement('canvas');
      c.width = probe.naturalWidth;
      c.height = probe.naturalHeight;
      c.getContext('2d').drawImage(probe, 0, 0);
      resolve(c.toDataURL('image/png'));
    };
    probe.onerror = () => resolve(dataUrl);
    probe.src = dataUrl;
  });
  const blob = await (await fetch(dataUrl)).blob();
  const st = { still, blob, url: null };
  gifState.set(btnSel, st);
  img.src = still;
  img.hidden = false;

  if (!btn.dataset.gifBound) {
    btn.dataset.gifBound = '1';
    const play = () => {
      const cur = gifState.get(btnSel);
      if (!cur) return;
      if (cur.url) URL.revokeObjectURL(cur.url);
      cur.url = URL.createObjectURL(cur.blob); // 새 주소라서 항상 첫 장면부터 재생
      img.src = cur.url;
      btn.classList.add('playing');
    };
    const stop = () => {
      const cur = gifState.get(btnSel);
      if (!cur) return;
      img.src = cur.still;
      if (cur.url) { URL.revokeObjectURL(cur.url); cur.url = null; }
      btn.classList.remove('playing');
    };
    btn.addEventListener('mouseenter', play);
    btn.addEventListener('focus', play);
    btn.addEventListener('mouseleave', stop);
    btn.addEventListener('blur', stop);
  }
}

// ---------- 확정 → 이미지 저장 ----------
// 실제 파일 이름은 main.js 의 sanitize 가 정함 (여기는 팝업 안내용)
function saveFolderName() {
  return state.names.top.replace(/[\\/:*?"<>|\r\n\t]/g, '').trim().replace(/[. ]+$/, '') || '협상';
}
function saveBaseName() {
  return `${saveFolderName()}_${today()}`;
}

// 둘 다 [진행] 을 누르면 표만 이미지로 저장 (방송인 PC 의 저장 폴더). 저장 뒤 체크는 풀림
async function saveDeal() {
  picker.close();
  document.body.classList.add('capturing');
  board.render(state, { plain: true }); // 내 칸 −/+ 버튼 없이 개수만
  // 팝업이 화면에서 사라진 뒤에 캡처되도록 두 프레임 기다림
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  const r = $('#board').getBoundingClientRect();
  const rect = { x: r.left, y: r.top, width: r.width, height: r.height };
  let result;
  try {
    const log = { names: state.names, items: state.items, lines: chatLog };
    const { file, logFile } = await bridge.saveCapture(rect, state.names.top.trim(), log);
    toast(logFile ? `저장됨: ${file} (+ 채팅 기록 .txt)` : `저장됨: ${file}`);
    result = { type: 'saved', ok: true, text: '협상이 확정돼서 방송인 PC 에 이미지와 채팅 기록이 저장됐어요' };
  } catch (err) {
    console.error(err);
    toast('저장 실패: ' + err.message);
    result = { type: 'saved', ok: false, text: '협상은 확정됐지만 이미지 저장에 실패했어요' };
  } finally {
    document.body.classList.remove('capturing');
  }
  state.checks = { top: false, bottom: false };
  render();
  sendViewer(result);
  systemChat(result.ok ? '협상 확정! 이미지로 저장했어요' : '협상 확정 (이미지 저장 실패)');
}

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3000);
}

init();

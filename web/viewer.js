// 시청자 웹 로직
// 흐름: 코드 입력 → (치지직 로그인 → 이 페이지로 돌아옴) → 방송인에게 연결 → 방송인이 닉네임 확인 → 입장
// 치지직 Client Secret 은 방송인 프로그램에만 있음. 여기서는 로그인 후 받은 "인증 코드"만 방송인에게 넘김.
(function () {
  const P = window.NegoProtocol;
  const CFG = window.NEGO_CONFIG || {};
  const query = new URLSearchParams(location.search);
  const peerOptions = NegoNet.peerOptionsFrom(location.search, CFG.peer || {});
  const GUEST = query.get('guest') === '1'; // 방송인이 게스트 입장을 허용했을 때만 통과 (테스트용)
  const AUTH_URL = 'https://chzzk.naver.com/account-interlock';

  // 치지직 로그인 페이지에 다녀오는 동안 기억할 값 (탭을 닫으면 사라짐)
  const SS = {
    get: (k) => { try { return sessionStorage.getItem(`nego.${k}`) || ''; } catch { return ''; } },
    set: (k, v) => { try { sessionStorage.setItem(`nego.${k}`, v); } catch { /* 저장 불가 */ } },
    del: (k) => { try { sessionStorage.removeItem(`nego.${k}`); } catch { /* 무시 */ } },
  };

  const $ = (sel) => document.querySelector(sel);
  const codeInput = $('#codeInput');
  let conn = null;          // 방송인과의 연결
  let emoteParts = P.emoteAssembler(); // 방송인이 나눠 보내는 이모티콘 그림 모으기
  let rejectReason = '';    // 방송인이 거절한 이유 (연결이 끊길 때 보여줌)

  let pickerWaiting = false; // [추가] 를 누르고 방송인에게 항목 목록을 기다리는 중
  const act = (a) => conn && conn.send({ type: 'act', ...a });

  const board = NegoBoard.create($('#board'), {
    mySide: 'top',
    placeholder: '내 닉네임',
    onButton: (side, kind) => {
      if (side !== 'top') return;
      if (!conn) { toast('먼저 접속하세요'); return; }
      if (kind === 'add') { pickerWaiting = true; act({ op: 'menu' }); } // 목록이 오면 팝업 열림
      else if (kind === 'plus') act({ op: 'nudge' });
      else if (kind === 'x') act({ op: 'reject' });
      else if (kind === 'check') act({ op: 'check' });
    },
    onCount: (side, index, delta) => act({ op: 'count', index, delta }),
    onClear: () => act({ op: 'clear' }),
  });
  const picker = NegoPicker.create({ onPick: (label) => act({ op: 'add', label }) });
  const confirmBox = NegoConfirm.create({ mySide: 'top', onAnswer: (yes) => act({ op: 'confirm', yes }) });
  confirmBox.setNote('둘 다 [진행] 을 누르면 방송인 PC 에 이미지로 저장돼요');
  const chat = NegoChat.create($('#chat'), {
    onSend: (parts) => conn && conn.send({ type: 'chat', parts }),
    emptyText: '접속하면 방송인과 채팅할 수 있어요',
    placeholder: '메시지 (!추가 ○○ 로 항목 추가)',
  });

  function resetBoard() {
    const st = P.emptyState('');
    board.render(st);
    confirmBox.render(st);
    picker.close();
    pickerWaiting = false;
  }

  function redirectUri() {
    return CFG.redirectUri || `${location.origin}${location.pathname}`;
  }

  function setJoinStatus(text, isError = false) {
    $('#joinStatus').textContent = text;
    $('#joinStatus').classList.toggle('err', isError);
  }

  function showJoined(joined) {
    $('#joinForm').hidden = joined;
    $('#inRoom').hidden = !joined;
    chat.setEnabled(joined);
  }

  function setBusy(busy) {
    $('#joinBtn').disabled = busy;
    codeInput.disabled = busy;
  }

  // ---------- 치지직 로그인 ----------
  function randomState() {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function startLogin() {
    const state = randomState();
    SS.set('oauthState', state);
    const url = new URL(AUTH_URL);
    url.searchParams.set('clientId', CFG.chzzkClientId);
    url.searchParams.set('redirectUri', redirectUri());
    url.searchParams.set('state', state);
    location.href = url.toString();
  }

  // 치지직에서 돌아왔을 때: 주소의 code/state 를 꺼내고 주소창은 깨끗하게
  function takeLoginResult() {
    if (!query.has('code') && !query.has('state')) return;
    const code = query.get('code') || '';
    const state = query.get('state') || '';
    const expected = SS.get('oauthState');
    SS.del('oauthState');
    query.delete('code');
    query.delete('state');
    const rest = query.toString();
    history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : ''));

    if (!code) { setJoinStatus('치지직 로그인이 취소됐어요', true); SS.del('room'); return; }
    if (!expected || state !== expected) {
      setJoinStatus('로그인 정보가 맞지 않아요. 다시 시도하세요', true);
      SS.del('room');
      return;
    }
    SS.set('authCode', code);
    SS.set('authState', state);
  }

  // ---------- 접속 로딩 화면 (A: web/img/loading.gif) ----------
  // 그림은 페이지를 열 때 미리 받아둠 → [접속] 을 누르는 순간 바로 뜸
  // 연결(방송인 확인)까지 끝나고 + 뜬 지 2초가 지나면 사라짐. 실패하면 바로 사라짐. 누르면 건너뜀
  const SPLASH_MIN_MS = 2000;
  const splash = (() => {
    const box = $('#splash');
    const img = $('#splashImg');
    let ready = false;   // 그림을 받아둠 (없으면 로딩 화면 없이 진행)
    let shownAt = 0;
    let timer = null;
    // 그림 주소는 index.html 에 있음 (배포 때 버전이 붙음). 숨겨져 있어도 미리 받아둠
    if (img.complete && img.naturalWidth > 0) ready = true;
    else img.addEventListener('load', () => { ready = true; });
    $('#splashCredit').textContent = (window.CREDITS && window.CREDITS.loading) || '';

    const hideNow = () => {
      clearTimeout(timer);
      if (box.hidden) return;
      box.classList.add('out');
      timer = setTimeout(() => { box.hidden = true; box.classList.remove('out'); }, 400);
    };
    box.addEventListener('click', hideNow);
    return {
      show() {
        if (!ready) return;
        clearTimeout(timer);
        box.classList.remove('out');
        box.hidden = false;
        shownAt = performance.now();
      },
      // 연결 성공: 2초는 채우고 사라짐
      done() {
        if (box.hidden) return;
        clearTimeout(timer);
        timer = setTimeout(hideNow, Math.max(0, SPLASH_MIN_MS - (performance.now() - shownAt)));
      },
      fail: hideNow,
    };
  })();

  // ---------- 접속 ----------
  async function connect(code) {
    // 인증 코드는 한 번만 쓸 수 있으니 꺼내면서 지움
    const authCode = SS.get('authCode');
    const authState = SS.get('authState');
    SS.del('authCode');
    SS.del('authState');
    SS.del('room');

    rejectReason = '';
    setBusy(true);
    setJoinStatus('방송인에게 연결하는 중…');
    splash.show();
    try {
      conn = await NegoNet.joinRoom(code, { peerOptions, onMessage, onClose });
    } catch (err) {
      conn = null;
      setBusy(false);
      setJoinStatus(err.message, true);
      splash.fail();
      return;
    }
    conn.send({ type: 'hello', proto: P.PROTO_VERSION, authCode, authState, guest: GUEST && !authCode });
    setJoinStatus('방송인이 확인하는 중…');
  }

  function onMessage(data) {
    const m = P.parseHostMessage(data);
    if (!m) return;
    if (m.type === 'welcome') {
      chat.clear(); // 새로 들어오면 이전 채팅은 지움
      setBusy(false);
      showJoined(true);
      $('#roomStatus').textContent = `${m.name} 님으로 접속했어요`;
      splash.done();
    } else if (m.type === 'state') {
      board.render(m.state);
      confirmBox.render(m.state);
      if (m.state.confirm) picker.close();
    } else if (m.type === 'emotes') {
      chat.setEmotes(m.names, m.names.length ? '' : '방송인 PC 에 이모티콘이 없어요');
    } else if (m.type === 'emote') {
      const done = emoteParts.add(m);
      if (done) chat.setEmoteImage(done.name, done.src);
    } else if (m.type === 'look') {
      NegoFonts.applyFont(m.font); // 방송인이 고른 글꼴
    } else if (m.type === 'flash') {
      board.flash(m.color);
    } else if (m.type === 'menu') {
      if (pickerWaiting) picker.open(m.categories);
      pickerWaiting = false;
    } else if (m.type === 'saved') {
      toast(m.text);
    } else if (m.type === 'chat') {
      chat.add(m);
    } else if (m.type === 'reject') {
      rejectReason = m.reason;
    }
  }

  function onClose() {
    const wasJoined = !$('#inRoom').hidden;
    conn = null;
    splash.fail();
    chat.setEmotes([], '접속하면 쓸 수 있어요');
    emoteParts = P.emoteAssembler();
    setBusy(false);
    showJoined(false);
    resetBoard();
    if (rejectReason) setJoinStatus(rejectReason, true);
    else setJoinStatus(wasJoined ? '연결이 끊겼어요' : '연결하지 못했어요', true);
    if (wasJoined) chat.add({ from: 'system', text: '연결이 끊겼어요' });
  }

  $('#joinForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = codeInput.value.trim();
    if (!P.isRoomCode(code)) { setJoinStatus('코드는 숫자 4자리예요', true); return; }
    if (GUEST || SS.get('authCode')) { connect(code); return; }
    SS.set('room', code); // 로그인하고 돌아오면 이 코드로 바로 접속
    if (!CFG.chzzkClientId) { setJoinStatus('치지직 Client ID 설정이 없어요 (config.js)', true); return; }
    setJoinStatus('치지직 로그인으로 이동해요…');
    startLogin();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    $('#aboutModal').hidden = true;
    if (confirmBox.isOpen()) act({ op: 'confirm', yes: false }); // Esc = 거절
    picker.close();
  });
  codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 4); });
  $('#leaveBtn').addEventListener('click', () => { rejectReason = '방에서 나왔어요'; if (conn) conn.close(); });

  // ---------- 출처 (shared/credits.js) ----------
  function openCredits() {
    const credits = window.CREDITS || { images: [], fonts: [] };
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
    $('#aboutImagesTitle').hidden = images.length === 0;
    $('#aboutFontsTitle').hidden = fonts.length === 0;
    $('#aboutModal').hidden = false;
  }
  $('#creditsBtn').addEventListener('click', openCredits);
  $('#aboutModal').addEventListener('click', (e) => {
    if (e.target.id === 'aboutModal' || e.target.closest('[data-close]')) $('#aboutModal').hidden = true;
  });

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3000);
  }

  // ---------- 시작 ----------
  chat.setEmotes([], '접속하면 쓸 수 있어요');
  resetBoard();
  showJoined(false);
  if (GUEST) $('#joinBtn').textContent = '게스트로 접속';
  takeLoginResult();
  const pending = SS.get('room');
  if (pending) {
    codeInput.value = pending;
    if (SS.get('authCode')) connect(pending);
  }
  codeInput.focus();
})();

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
  let rejectReason = '';    // 방송인이 거절한 이유 (연결이 끊길 때 보여줌)

  const board = NegoBoard.create($('#board'), {
    mySide: 'top',
    placeholder: '내 닉네임',
    onButton: () => toast('버튼 기능은 다음 업데이트에서 연결돼요'),
  });
  const chat = NegoChat.create($('#chat'), {
    onSend: (text) => conn && conn.send({ type: 'chat', text }),
    emptyText: '접속하면 방송인과 채팅할 수 있어요',
  });

  function resetBoard() { board.render(P.emptyState('')); }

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
    try {
      conn = await NegoNet.joinRoom(code, { peerOptions, onMessage, onClose });
    } catch (err) {
      conn = null;
      setBusy(false);
      setJoinStatus(err.message, true);
      return;
    }
    conn.send({ type: 'hello', proto: P.PROTO_VERSION, authCode, authState, guest: GUEST && !authCode });
    setJoinStatus('방송인이 확인하는 중…');
  }

  function onMessage(data) {
    const m = P.parseHostMessage(data);
    if (!m) return;
    if (m.type === 'welcome') {
      setBusy(false);
      showJoined(true);
      $('#roomStatus').textContent = `${m.name} 님으로 접속했어요`;
    } else if (m.type === 'state') {
      board.render(m.state);
    } else if (m.type === 'chat') {
      chat.add(m);
    } else if (m.type === 'reject') {
      rejectReason = m.reason;
    }
  }

  function onClose() {
    const wasJoined = !$('#inRoom').hidden;
    conn = null;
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
  codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 4); });
  $('#leaveBtn').addEventListener('click', () => { rejectReason = '방에서 나왔어요'; if (conn) conn.close(); });

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3000);
  }

  // ---------- 시작 ----------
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

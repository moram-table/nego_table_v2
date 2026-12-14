// 방송인 ↔ 시청자 연결 (PeerJS / WebRTC)
// PeerJS 서버는 서로를 "찾는" 데만 쓰고, 실제 데이터(상태·채팅)는 두 PC 가 직접 주고받는다.
// peerOptions 를 비워두면 PeerJS 공개 무료 서버(0.peerjs.com)를 쓴다.
(function (root) {
  const P = root.NegoProtocol;
  const PING_MS = 4000;      // 살아있다는 신호 주기
  const SILENT_MS = 15000;   // 이 시간 동안 아무것도 안 오면 끊긴 걸로 봄
  const JOIN_TIMEOUT_MS = 12000;
  const OPEN_TRIES = 12;     // 코드가 겹치면 다른 코드로 다시 시도하는 횟수

  // 보내기: 16KB 넘는 메시지는 조각으로 나눠 보냄 (PeerJS JSON 한계)
  function sendSplit(conn, msg) {
    P.wireSplit(msg).forEach((part) => conn.send(part));
  }

  // 연결 하나에 살아있음 확인(ping)을 붙임. 끊기면 onGone 한 번만 호출
  function watch(conn, onData, onGone) {
    const joiner = P.wireJoiner();
    let last = Date.now();
    let gone = false;
    const finish = () => {
      if (gone) return;
      gone = true;
      clearInterval(timer);
      try { conn.close(); } catch { /* 이미 닫힘 */ }
      onGone();
    };
    const timer = setInterval(() => {
      if (Date.now() - last > SILENT_MS) return finish();
      try { conn.send({ type: 'ping' }); } catch { finish(); }
    }, PING_MS);
    conn.on('data', (data) => {
      last = Date.now();
      if (data && data.type === 'ping') return;
      if (data && data.type === 'bye') return finish();
      if (data && data.type === 'wire') {
        const whole = joiner.add(data);
        if (whole) onData(whole);
        return;
      }
      onData(data);
    });
    conn.on('close', finish);
    conn.on('error', finish);
    return finish;
  }

  function newPeer(id, peerOptions) {
    const Peer = root.Peer;
    if (!Peer) throw new Error('PeerJS 를 불러오지 못했어요');
    return id ? new Peer(id, { ...peerOptions }) : new Peer({ ...peerOptions });
  }

  // ---------- 방송인: 방 열기 ----------
  // onConnect(conn) / onMessage(conn, rawData) / onLeave(conn) / onProblem(text)
  async function openRoom({ peerOptions = {}, onConnect, onMessage, onLeave, onProblem = () => {} }) {
    let peer = null;
    let code = null;
    for (let i = 0; i < OPEN_TRIES && !peer; i += 1) {
      const tryCode = P.makeRoomCode();
      const p = newPeer(P.peerIdFor(tryCode), peerOptions);
      // eslint-disable-next-line no-await-in-loop
      const result = await new Promise((resolve) => {
        p.once('open', () => resolve('ok'));
        p.once('error', (err) => resolve(err && err.type === 'unavailable-id' ? 'taken' : err));
      });
      if (result === 'ok') { peer = p; code = tryCode; break; }
      p.destroy();
      if (result !== 'taken') throw new Error(`연결 서버에 접속하지 못했어요 (${(result && result.type) || result})`);
    }
    if (!peer) throw new Error('빈 코드를 찾지 못했어요. 잠시 뒤 다시 시도하세요');

    const finishers = new Map();
    let closed = false;

    peer.on('connection', (conn) => {
      conn.on('open', () => {
        const finish = watch(conn, (data) => onMessage(conn, data), () => {
          finishers.delete(conn);
          if (!closed) onLeave(conn);
        });
        finishers.set(conn, finish);
        onConnect(conn);
      });
    });
    // 찾기 서버와 연결이 잠깐 끊기면(이미 들어온 시청자는 그대로) 다시 붙음
    peer.on('disconnected', () => {
      if (closed) return;
      onProblem('연결 서버와 끊겨서 다시 연결하는 중…');
      setTimeout(() => { if (!closed && peer.disconnected) peer.reconnect(); }, 1500);
    });
    peer.on('error', (err) => {
      if (!closed) onProblem(`연결 문제: ${err.type || err.message}`);
    });

    return {
      code,
      send(conn, msg) { try { if (conn.open) sendSplit(conn, msg); } catch { /* 끊긴 연결 */ } },
      kick(conn, lastMsg) {
        if (lastMsg) { try { sendSplit(conn, lastMsg); } catch { /* 무시 */ } }
        // 마지막 메시지가 도착할 틈을 주고 끊음
        setTimeout(() => {
          try { conn.send({ type: 'bye' }); } catch { /* 무시 */ }
          const f = finishers.get(conn);
          if (f) f(); else try { conn.close(); } catch { /* 무시 */ }
        }, 300);
      },
      close() {
        closed = true;
        finishers.forEach((f, conn) => { try { conn.send({ type: 'bye' }); } catch { /* 무시 */ } f(); });
        finishers.clear();
        setTimeout(() => peer.destroy(), 200);
      },
    };
  }

  // ---------- 시청자: 방 들어가기 ----------
  // onMessage(rawData) / onClose()
  function joinRoom(code, { peerOptions = {}, onMessage, onClose }) {
    return new Promise((resolve, reject) => {
      if (!P.isRoomCode(code)) { reject(new Error('코드는 숫자 4자리예요')); return; }
      const peer = newPeer(null, peerOptions);
      let settled = false;
      let finish = null;
      const fail = (text) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        peer.destroy();
        reject(new Error(text));
      };
      const timer = setTimeout(() => fail('방을 찾을 수 없어요. 코드를 확인하세요'), JOIN_TIMEOUT_MS);

      peer.on('error', (err) => {
        if (err && err.type === 'peer-unavailable') fail('방을 찾을 수 없어요. 코드를 확인하세요');
        else if (!settled) fail(`연결하지 못했어요 (${(err && err.type) || err})`);
      });
      peer.on('open', () => {
        const conn = peer.connect(P.peerIdFor(code), { reliable: true, serialization: 'json' });
        conn.on('open', () => {
          if (settled) { conn.close(); return; }
          settled = true;
          clearTimeout(timer);
          finish = watch(conn, onMessage, () => {
            peer.destroy();
            onClose();
          });
          // 탭을 닫으면 방송인에게 바로 알림
          root.addEventListener('pagehide', () => { try { conn.send({ type: 'bye' }); } catch { /* 무시 */ } });
          resolve({
            send(msg) { try { if (conn.open) sendSplit(conn, msg); } catch { /* 끊김 */ } },
            close() { try { conn.send({ type: 'bye' }); } catch { /* 무시 */ } setTimeout(() => finish && finish(), 100); },
          });
        });
      });
    });
  }

  // 개발·테스트용: 주소 뒤에 ?peer=localhost:9000 을 붙이면 내 PC 의 PeerJS 서버를 씀
  // (다른 주소로 바꿔치기하는 링크를 막으려고 localhost / 127.0.0.1 만 허용)
  function peerOptionsFrom(search, fallback = {}) {
    const m = /^(localhost|127\.0\.0\.1):(\d{2,5})$/.exec(new URLSearchParams(search).get('peer') || '');
    if (!m) return fallback;
    return { host: m[1], port: Number(m[2]), path: '/', secure: false };
  }

  root.NegoNet = { openRoom, joinRoom, peerOptionsFrom };
})(typeof self !== 'undefined' ? self : this);

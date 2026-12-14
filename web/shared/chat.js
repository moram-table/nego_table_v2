// 채팅 패널 (방송인 프로그램·시청자 웹 공통)
// - 메시지 글자는 textContent 로만 넣는다 (상대가 HTML 을 보내도 글자 그대로 보임)
// - 이모티콘: 입력칸 왼쪽 😀 버튼 → 목록에서 눌러 고르기(여러 개) → 입력칸 위에 쌓임 → [전송]
//   쌓인 이모티콘을 누르면 빠짐. 그림은 방송인 PC 의 data/img/icon 에서 옴
(function (root) {
  const MAX_LINES = 300; // 오래된 줄은 지움

  // el: <section class="card chat"> / opts: { onSend(text, emotes), emptyText, placeholder }
  function create(el, opts) {
    const P = root.NegoProtocol;
    el.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'card-head';
    head.textContent = '채팅';
    const log = document.createElement('div');
    log.className = 'chat-log';

    // 이모티콘 목록 (입력칸 위에 떠 있는 판)
    const panel = document.createElement('div');
    panel.className = 'emote-panel';
    panel.hidden = true;
    // 고른 이모티콘 (보내기 전)
    const tray = document.createElement('div');
    tray.className = 'emote-tray';
    tray.hidden = true;

    const form = document.createElement('form');
    form.className = 'chat-form';
    const emoteBtn = document.createElement('button');
    emoteBtn.type = 'button';
    emoteBtn.className = 'emote-btn';
    emoteBtn.textContent = '😀';
    emoteBtn.title = '이모티콘';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = P.CHAT_MAX;
    const placeholder = opts.placeholder || '메시지 입력';
    input.placeholder = placeholder;
    input.autocomplete = 'off';
    input.spellcheck = false;
    const send = document.createElement('button');
    send.type = 'submit';
    send.textContent = '전송';
    form.append(emoteBtn, input, send);
    // 아래쪽 묶음: [이모티콘 판(위에 떠 있음)] [고른 이모티콘] [입력칸]
    const bottom = document.createElement('div');
    bottom.className = 'chat-bottom';
    bottom.append(panel, tray, form);
    el.append(head, log, bottom);

    const images = new Map(); // 이모티콘 이름 → 그림 주소
    let names = [];           // 목록 순서
    let picked = [];          // 고른 이모티콘 이름들
    let panelNote = '';       // 목록 아래(또는 비었을 때) 안내 글

    const showEmpty = () => {
      const empty = document.createElement('div');
      empty.className = 'chat-empty';
      empty.textContent = opts.emptyText || '아직 메시지가 없어요';
      log.append(empty);
    };
    showEmpty();

    // ---------- 이모티콘 ----------
    function emoteImg(name, cls) {
      const img = document.createElement('img');
      img.className = cls;
      img.alt = name;
      img.title = name;
      img.dataset.emote = name;
      img.draggable = false;
      if (images.has(name)) img.src = images.get(name);
      else img.classList.add('loading'); // 그림이 아직 안 옴 (받으면 채워짐)
      return img;
    }

    function renderPanel() {
      panel.innerHTML = '';
      if (panelNote) {
        const note = document.createElement('div');
        note.className = 'emote-note';
        note.textContent = panelNote; // 줄바꿈은 CSS(pre-line)로
        panel.append(note);
      }
      names.forEach((name) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'emote-pick';
        b.append(emoteImg(name, 'emote-thumb'));
        b.addEventListener('click', () => pick(name));
        panel.append(b);
      });
    }

    function renderTray() {
      tray.innerHTML = '';
      tray.hidden = picked.length === 0;
      picked.forEach((name, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'emote-chip';
        b.title = `${name} (누르면 빼기)`;
        b.append(emoteImg(name, 'emote-thumb'));
        b.addEventListener('click', () => { picked.splice(i, 1); renderTray(); });
        tray.append(b);
      });
      if (picked.length) {
        const count = document.createElement('span');
        count.className = 'emote-count';
        count.textContent = `${picked.length}/${P.EMOTE_PER_MSG}`;
        tray.append(count);
      }
    }

    function pick(name) {
      if (input.disabled) return;
      if (picked.length >= P.EMOTE_PER_MSG) return;
      picked.push(name);
      renderTray();
    }

    const closePanel = () => { panel.hidden = true; emoteBtn.classList.remove('on'); };
    emoteBtn.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      emoteBtn.classList.toggle('on', !panel.hidden);
    });
    document.addEventListener('click', (e) => {
      if (!panel.hidden && !panel.contains(e.target) && e.target !== emoteBtn && !tray.contains(e.target)) closePanel();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanel(); });

    // 쓸 수 있는 이모티콘 목록 (이름 순서). 그림은 setEmoteImage 로 따로 들어올 수 있음
    // note: 목록 위에 보여줄 안내 (비었을 때 이유, 건너뛴 파일 등). 없으면 ''
    function setEmotes(list, note = '') {
      names = list.slice();
      panelNote = note || (names.length ? '' : '이모티콘이 없어요');
      picked = picked.filter((n) => names.includes(n));
      renderPanel();
      renderTray();
    }

    function setEmoteImage(name, src) {
      images.set(name, src);
      el.querySelectorAll('img[data-emote]').forEach((img) => {
        if (img.dataset.emote === name) { img.src = src; img.classList.remove('loading'); }
      });
    }

    // ---------- 보내기 ----------
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (input.disabled) return;
      const text = P.cleanChat(input.value);
      if (!text && !picked.length) return;
      opts.onSend(text, picked.slice());
      input.value = '';
      picked = [];
      renderTray();
      closePanel();
      input.focus();
    });

    // msg: { from: 'host'|'viewer'|'system', name, text, emotes }
    function add(msg) {
      const empty = log.querySelector('.chat-empty');
      if (empty) empty.remove();
      const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
      const line = document.createElement('div');
      line.className = `chat-msg ${msg.from}`;
      if (msg.from !== 'system') {
        const who = document.createElement('span');
        who.className = 'who';
        who.textContent = msg.name || (msg.from === 'host' ? '방송인' : '시청자');
        line.append(who);
      }
      if (msg.text) line.append(document.createTextNode(msg.text));
      if (msg.emotes && msg.emotes.length) {
        const box = document.createElement('span'); // 글자와 같은 줄에 이어서
        box.className = 'chat-emotes';
        msg.emotes.forEach((name) => box.append(emoteImg(name, 'chat-emote')));
        line.append(box);
      }
      log.append(line);
      while (log.children.length > MAX_LINES) log.firstChild.remove();
      if (nearBottom || msg.mine) log.scrollTop = log.scrollHeight;
      // 그림이 늦게 그려져도 맨 아래 유지
      line.querySelectorAll('img').forEach((img) => img.addEventListener('load', () => {
        if (nearBottom || msg.mine) log.scrollTop = log.scrollHeight;
      }, { once: true }));
    }

    function clear() { log.innerHTML = ''; showEmpty(); }

    function setEnabled(on) {
      input.disabled = !on;
      send.disabled = !on;
      emoteBtn.disabled = !on;
      if (!on) { closePanel(); picked = []; renderTray(); }
      input.placeholder = on ? placeholder : '연결되면 채팅할 수 있어요';
    }

    return { add, clear, setEnabled, setEmotes, setEmoteImage };
  }

  root.NegoChat = { create };
})(typeof self !== 'undefined' ? self : this);

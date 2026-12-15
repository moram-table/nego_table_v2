// 채팅 패널 (방송인 프로그램·시청자 웹 공통)
// - 입력칸 하나에 글자와 이모티콘을 섞어서 씀: 😀 → 이모티콘을 누르면 커서 자리에 들어감 (백스페이스로 지워짐)
// - 보낼 때는 parts: ['글자', { e: '이모티콘' }, …] 로 바꿔서 보냄 (protocol.js normalizeParts)
// - 받은 메시지는 글자는 textContent, 이모티콘은 <img> 로만 그림 (상대가 HTML 을 보내도 글자 그대로)
(function (root) {
  const MAX_LINES = 300; // 오래된 줄은 지움

  // el: <section class="card chat"> / opts: { onSend(parts), emptyText, placeholder }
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

    const form = document.createElement('form');
    form.className = 'chat-form';
    const emoteBtn = document.createElement('button');
    emoteBtn.type = 'button';
    emoteBtn.className = 'emote-btn';
    emoteBtn.textContent = '😀';
    emoteBtn.title = '이모티콘';
    // 글자 + 이모티콘 입력칸
    const input = document.createElement('div');
    input.className = 'chat-input';
    input.contentEditable = 'true';
    input.setAttribute('role', 'textbox');
    input.spellcheck = false;
    const placeholder = opts.placeholder || '메시지 입력';
    input.dataset.placeholder = placeholder;
    const send = document.createElement('button');
    send.type = 'submit';
    send.textContent = '전송';
    form.append(emoteBtn, input, send);

    // 아래쪽 묶음: [이모티콘 판(위에 떠 있음)] [입력칸]
    const bottom = document.createElement('div');
    bottom.className = 'chat-bottom';
    bottom.append(panel, form);
    el.append(head, log, bottom);

    const images = new Map(); // 이모티콘 이름 → 그림 주소
    let names = [];           // 목록 순서
    let panelNote = '';       // 목록 위 안내 글 (비었을 때 이유, 건너뛴 파일 등)
    let enabled = true;

    const showEmpty = () => {
      const empty = document.createElement('div');
      empty.className = 'chat-empty';
      empty.textContent = opts.emptyText || '아직 메시지가 없어요';
      log.append(empty);
    };
    showEmpty();

    // ---------- 이모티콘 그림 ----------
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
        b.addEventListener('mousedown', (e) => e.preventDefault()); // 입력칸 커서를 잃지 않게
        b.addEventListener('click', () => insertEmote(name));
        panel.append(b);
      });
      // 맨 아래 오른쪽 출처 (shared/credits.js 의 emote)
      const credit = root.CREDITS && root.CREDITS.emote;
      if (credit && names.length) {
        const c = document.createElement('div');
        c.className = 'emote-credit';
        c.textContent = credit;
        panel.append(c);
      }
    }

    // ---------- 입력칸 ----------
    // 마지막 커서 위치 (이모티콘 판을 누르는 동안 커서가 사라져도 그 자리에 넣으려고)
    let savedRange = null;
    document.addEventListener('selectionchange', () => {
      const sel = document.getSelection();
      if (sel.rangeCount && input.contains(sel.getRangeAt(0).startContainer)) savedRange = sel.getRangeAt(0).cloneRange();
    });

    function caretRange() {
      if (savedRange && input.contains(savedRange.startContainer)) return savedRange;
      const r = document.createRange(); // 커서가 없으면 맨 끝
      r.selectNodeContents(input);
      r.collapse(false);
      return r;
    }

    function placeCaretAfter(node) {
      const r = document.createRange();
      r.setStartAfter(node);
      r.collapse(true);
      const sel = document.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      savedRange = r.cloneRange();
    }

    function insertEmote(name) {
      if (!enabled) return;
      if (input.querySelectorAll('img[data-emote]').length >= P.EMOTE_PER_MSG) return; // 한 번에 10개까지
      input.focus();
      const r = caretRange();
      r.deleteContents();
      const img = emoteImg(name, 'input-emote');
      r.insertNode(img);
      placeCaretAfter(img);
      updateEmpty();
    }

    // 입력칸 내용 → parts
    function readParts() {
      const parts = [];
      const walk = (node) => {
        node.childNodes.forEach((n) => {
          if (n.nodeType === Node.TEXT_NODE) {
            parts.push(n.nodeValue.replace(/ /g, ' '));
          } else if (n.nodeName === 'IMG' && n.dataset.emote) {
            parts.push({ e: n.dataset.emote });
          } else if (n.nodeName === 'BR') {
            parts.push(' ');
          } else if (n.nodeType === Node.ELEMENT_NODE) {
            parts.push(' ');
            walk(n);
          }
        });
      };
      walk(input);
      return P.normalizeParts(parts);
    }

    // 다 지웠으면 칸을 완전히 비워서 안내 글(placeholder)이 다시 보이게
    function updateEmpty() {
      if (!input.querySelector('img') && !input.textContent.trim()) input.innerHTML = '';
    }
    input.addEventListener('input', updateEmpty);

    // 붙여넣기는 글자만 (다른 곳의 그림·서식은 안 들어오게)
    input.addEventListener('paste', (e) => {
      e.preventDefault();
      const text = (e.clipboardData || window.clipboardData).getData('text/plain').replace(/[\r\n]+/g, ' ');
      document.execCommand('insertText', false, text);
    });
    input.addEventListener('drop', (e) => e.preventDefault());

    // Enter = 보내기 (한글 입력 중인 Enter 는 글자 확정이라 무시)
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      if (!e.shiftKey) form.requestSubmit();
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!enabled) return;
      const parts = readParts();
      if (!parts) return;
      opts.onSend(parts);
      input.innerHTML = '';
      savedRange = null;
      closePanel();
      input.focus();
    });

    // ---------- 이모티콘 판 ----------
    const closePanel = () => { panel.hidden = true; emoteBtn.classList.remove('on'); };
    emoteBtn.addEventListener('mousedown', (e) => e.preventDefault());
    emoteBtn.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      emoteBtn.classList.toggle('on', !panel.hidden);
    });
    document.addEventListener('click', (e) => {
      if (!panel.hidden && !panel.contains(e.target) && e.target !== emoteBtn && !input.contains(e.target)) closePanel();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanel(); });

    // 쓸 수 있는 이모티콘 목록 (이름 순서). 그림은 setEmoteImage 로 따로 들어올 수 있음
    // note: 목록 위에 보여줄 안내 (비었을 때 이유, 건너뛴 파일 등). 없으면 ''
    function setEmotes(list, note = '') {
      names = list.slice();
      panelNote = note || (names.length ? '' : '이모티콘이 없어요');
      // 목록에서 빠진 이모티콘은 입력칸에서도 뺌
      input.querySelectorAll('img[data-emote]').forEach((img) => { if (!names.includes(img.dataset.emote)) img.remove(); });
      renderPanel();
    }

    function setEmoteImage(name, src) {
      images.set(name, src);
      el.querySelectorAll('img[data-emote]').forEach((img) => {
        if (img.dataset.emote === name) { img.src = src; img.classList.remove('loading'); }
      });
    }

    // ---------- 메시지 표시 ----------
    // msg: { from: 'host'|'viewer'|'system', name, parts } (또는 text)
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
      (msg.parts || [msg.text || '']).forEach((p) => {
        if (typeof p === 'string') line.append(document.createTextNode(p));
        else line.append(emoteImg(p.e, 'chat-emote'));
      });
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
      enabled = on;
      input.contentEditable = on ? 'true' : 'false';
      input.classList.toggle('disabled', !on);
      send.disabled = !on;
      emoteBtn.disabled = !on;
      if (!on) { closePanel(); input.innerHTML = ''; }
      input.dataset.placeholder = on ? placeholder : '연결되면 채팅할 수 있어요';
    }

    return { add, clear, setEnabled, setEmotes, setEmoteImage };
  }

  root.NegoChat = { create };
})(typeof self !== 'undefined' ? self : this);

// 채팅 패널 (방송인 프로그램·시청자 웹 공통)
// 메시지 글자는 textContent 로만 넣는다 (상대가 HTML 을 보내도 글자 그대로 보임)
(function (root) {
  const MAX_LINES = 300; // 오래된 줄은 지움

  // el: <section class="card chat"> / opts: { onSend(text), emptyText, placeholder }
  function create(el, opts) {
    el.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'card-head';
    head.textContent = '채팅';
    const log = document.createElement('div');
    log.className = 'chat-log';
    const form = document.createElement('form');
    form.className = 'chat-form';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = root.NegoProtocol.CHAT_MAX;
    const placeholder = opts.placeholder || '메시지 입력';
    input.placeholder = placeholder;
    input.autocomplete = 'off';
    input.spellcheck = false;
    const send = document.createElement('button');
    send.type = 'submit';
    send.textContent = '전송';
    form.append(input, send);
    el.append(head, log, form);

    const showEmpty = () => {
      const empty = document.createElement('div');
      empty.className = 'chat-empty';
      empty.textContent = opts.emptyText || '아직 메시지가 없어요';
      log.append(empty);
    };
    showEmpty();

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = root.NegoProtocol.cleanChat(input.value);
      if (!text || input.disabled) return;
      opts.onSend(text);
      input.value = '';
      input.focus();
    });

    // msg: { from: 'host'|'viewer'|'system', name, text }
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
      line.append(document.createTextNode(msg.text));
      log.append(line);
      while (log.children.length > MAX_LINES) log.firstChild.remove();
      if (nearBottom || msg.mine) log.scrollTop = log.scrollHeight;
    }

    function clear() { log.innerHTML = ''; showEmpty(); }

    function setEnabled(on) {
      input.disabled = !on;
      send.disabled = !on;
      input.placeholder = on ? placeholder : '연결되면 채팅할 수 있어요';
    }

    return { add, clear, setEnabled };
  }

  root.NegoChat = { create };
})(typeof self !== 'undefined' ? self : this);

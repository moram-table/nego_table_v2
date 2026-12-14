// 협상 표 그리기 (방송인 프로그램·시청자 웹 공통)
// 위(top) = 시청자 칸, 아래(bottom) = 방송인 칸. 내 칸 버튼만 누를 수 있다.
(function (root) {
  const ICONS = {
    plus: '<svg class="ico ico-plus" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16" /></svg>',
    x: '<svg class="ico ico-x" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>',
    check: '<svg class="ico ico-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12.5l5 5 10-11" /></svg>',
  };
  // 버튼 4개 (지금은 모양만. 기능은 onButton 에서 연결)
  const BUTTONS = [
    { kind: 'add', label: '추가', html: '<span class="txt">추가</span>' },
    { kind: 'plus', label: '+', html: ICONS.plus },
    { kind: 'x', label: 'X', html: ICONS.x },
    { kind: 'check', label: '체크', html: ICONS.check },
  ];

  function bar(side, opts) {
    const el = document.createElement('div');
    el.className = 'bar';
    el.dataset.side = side;
    const name = document.createElement('div');
    name.className = 'name';
    name.dataset.placeholder = side === 'top' ? (opts.placeholder || 'OOO') : '';
    el.append(name);
    BUTTONS.forEach((b) => {
      const btn = document.createElement('button');
      btn.className = `bar-btn ${b.kind}`;
      btn.dataset.kind = b.kind;
      btn.dataset.side = side;
      btn.setAttribute('aria-label', b.label);
      btn.title = b.label;
      btn.innerHTML = b.html; // 고정된 아이콘만 (상대가 보낸 글자는 절대 innerHTML 로 넣지 않음)
      btn.disabled = side !== opts.mySide;
      btn.addEventListener('click', () => opts.onButton && opts.onButton(side, b.kind));
      el.append(btn);
    });
    return el;
  }

  function itemsBox(side) {
    const wrap = document.createElement('div');
    wrap.className = 'items-wrap';
    const box = document.createElement('section');
    box.className = 'items';
    box.dataset.side = side;
    wrap.append(box);
    return wrap;
  }

  // el: 표를 넣을 <main class="board"> / opts: { mySide: 'top'|'bottom', placeholder, onButton(side, kind) }
  function create(el, opts) {
    el.innerHTML = '';
    const divider = document.createElement('hr');
    divider.className = 'divider';
    el.append(bar('top', opts), itemsBox('top'), divider, itemsBox('bottom'), bar('bottom', opts));

    function render(state) {
      ['top', 'bottom'].forEach((side) => {
        el.querySelector(`.bar[data-side="${side}"] .name`).textContent = state.names[side] || '';
        el.querySelector(`.bar[data-side="${side}"] .bar-btn.check`).classList.toggle('on', Boolean(state.checks[side]));
        const box = el.querySelector(`.items[data-side="${side}"]`);
        box.innerHTML = '';
        state.items[side].forEach((item) => {
          const row = document.createElement('div');
          row.className = 'row';
          const label = document.createElement('span');
          label.className = 'label';
          label.textContent = item.label;
          const count = document.createElement('span');
          count.className = 'count';
          count.textContent = `× ${item.count}`;
          row.append(label, count);
          box.append(row);
        });
      });
    }
    return { render };
  }

  root.NegoBoard = { create };
})(typeof self !== 'undefined' ? self : this);

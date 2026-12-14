// 협상 표 그리기 (방송인 프로그램·시청자 웹 공통)
// 위(top) = 시청자 칸, 아래(bottom) = 방송인 칸. 내 칸 버튼만 누를 수 있다.
(function (root) {
  const ICONS = {
    plus: '<svg class="ico ico-plus" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16" /></svg>',
    // X = + 를 45° 돌린 모양 (두께·크기 같음)
    x: '<svg class="ico ico-plus" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16" transform="rotate(45 12 12)" /></svg>',
    check: '<svg class="ico ico-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12.5l5 5 10-11" /></svg>',
  };
  // 버튼 4개: 추가(항목 고르기) / +(너도 추가해줘) / X(거래 안 함) / 체크(진행)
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

  function itemsBox(side, opts) {
    const wrap = document.createElement('div');
    wrap.className = 'items-wrap';
    if (side === opts.mySide) {
      // 전체 삭제: 확인 없이 누르면 바로 내 칸 항목을 모두 지움
      const clear = document.createElement('button');
      clear.className = 'clear-btn';
      clear.dataset.side = side;
      clear.textContent = '전체 삭제';
      clear.hidden = true;
      clear.addEventListener('click', () => opts.onClear && opts.onClear(side));
      wrap.append(clear);
    }
    const box = document.createElement('section');
    box.className = 'items';
    box.dataset.side = side;
    wrap.append(box);
    return wrap;
  }

  // 카운터 버튼 아이콘: 세 개 모두 같은 선 굵기·크기, 가운데 정렬 (글자 대신 그림이라 글꼴 영향 없음)
  const SMALL = {
    plus: '<svg class="cnt-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>',
    minus: '<svg class="cnt-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>',
    del: '<svg class="cnt-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5v19M2.5 12h19" transform="rotate(45 12 12)" /></svg>', // 돌리면 작아 보여서 조금 길게
  };

  // 내 칸 항목: v1 처럼 [× 또는 −] [개수] [+]
  function counter(side, index, count, onCount) {
    const box = document.createElement('div');
    box.className = 'counter';
    const minus = document.createElement('button');
    minus.innerHTML = count === 1 ? SMALL.del : SMALL.minus;
    minus.dataset.kind = count === 1 ? 'del' : 'minus';
    minus.title = count === 1 ? '삭제' : '하나 빼기';
    minus.addEventListener('click', () => onCount && onCount(side, index, -1));
    const num = document.createElement('span');
    num.textContent = count;
    const plus = document.createElement('button');
    plus.innerHTML = SMALL.plus;
    plus.dataset.kind = 'plus';
    plus.title = '하나 더하기';
    plus.addEventListener('click', () => onCount && onCount(side, index, 1));
    box.append(minus, num, plus);
    return box;
  }

  // el: 표를 넣을 <main class="board">
  // opts: { mySide: 'top'|'bottom', placeholder, onButton(side, kind), onCount(side, index, delta), onClear(side) }
  function create(el, opts) {
    el.innerHTML = '';
    const divider = document.createElement('hr');
    divider.className = 'divider';
    el.append(bar('top', opts), itemsBox('top', opts), divider, itemsBox('bottom', opts), bar('bottom', opts));

    // plain: 저장 이미지용 (내 칸도 개수만 표시)
    function render(state, { plain = false } = {}) {
      ['top', 'bottom'].forEach((side) => {
        el.querySelector(`.bar[data-side="${side}"] .name`).textContent = state.names[side] || '';
        el.querySelector(`.bar[data-side="${side}"] .bar-btn.check`).classList.toggle('on', Boolean(state.checks[side]));
        const clear = el.querySelector(`.clear-btn[data-side="${side}"]`);
        if (clear) clear.hidden = state.items[side].length === 0;
        const box = el.querySelector(`.items[data-side="${side}"]`);
        box.innerHTML = '';
        state.items[side].forEach((item, i) => {
          const row = document.createElement('div');
          row.className = 'row';
          const label = document.createElement('span');
          label.className = 'label';
          label.textContent = item.label;
          if (side === opts.mySide && !plain) {
            row.append(label, counter(side, i, item.count, opts.onCount));
          } else {
            const count = document.createElement('span');
            count.className = 'count';
            count.textContent = `× ${item.count}`;
            row.append(label, count);
          }
          box.append(row);
        });
      });
    }
    // 표 테두리 깜빡임: 'green' ([+] 너도 추가해줘) / 'red' ([X] 거래 안 함). 누를 때마다 처음부터
    function flash(color) {
      el.classList.remove('flash-green', 'flash-red');
      void el.offsetWidth; // 애니메이션 다시 시작
      el.classList.add(`flash-${color}`);
    }
    el.addEventListener('animationend', () => el.classList.remove('flash-green', 'flash-red'));

    return { render, flash };
  }

  root.NegoBoard = { create };
})(typeof self !== 'undefined' ? self : this);

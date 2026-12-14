// [추가] 항목 선택 팝업 (v1 의 + 팝업과 같음). 방송인 프로그램·시청자 웹 공통
// 카테고리는 방송인 PC 의 data/menu.json + 카테고리 파일(judge.json, loa.json …)
(function (root) {
  // opts: { onPick(label) }
  function create(opts) {
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.id = 'pickerModal';
    modal.hidden = true;
    modal.innerHTML = `
      <div class="modal-box picker">
        <div class="modal-head"><span>항목 선택</span><button class="close" data-close aria-label="닫기">×</button></div>
        <div class="accordion"></div>
      </div>`;
    document.body.append(modal);
    const acc = modal.querySelector('.accordion');

    const close = () => { modal.hidden = true; };
    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.closest('[data-close]')) close();
    });

    // categories: [{ label, items: [문자열] }]
    function open(categories) {
      acc.innerHTML = '';
      if (!categories.length) {
        const empty = document.createElement('div');
        empty.className = 'acc-empty';
        empty.textContent = '항목이 없어요 (방송인 메뉴 [항목 변경] 에서 추가)';
        acc.append(empty);
      }
      categories.forEach((cat) => {
        const head = document.createElement('button');
        head.className = 'acc-head';
        head.textContent = cat.label;
        const body = document.createElement('div');
        body.className = 'acc-body';
        body.hidden = true;
        if (!cat.items.length) {
          const empty = document.createElement('div');
          empty.className = 'acc-empty';
          empty.textContent = '항목 없음';
          body.append(empty);
        }
        cat.items.forEach((label) => {
          const item = document.createElement('button');
          item.className = 'acc-item';
          item.textContent = label;
          item.addEventListener('click', () => { close(); opts.onPick(label); });
          body.append(item);
        });
        head.addEventListener('click', () => {
          body.hidden = !body.hidden;
          head.classList.toggle('open', !body.hidden);
        });
        acc.append(head, body);
      });
      modal.hidden = false;
    }

    return { open, close, isOpen: () => !modal.hidden };
  }

  root.NegoPicker = { create };
})(typeof self !== 'undefined' ? self : this);

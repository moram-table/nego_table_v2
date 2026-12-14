// 협상 확정 팝업: 양쪽이 모두 체크하면 둘 다에게 뜸. 둘 다 [진행] 이면 저장, 한 명이라도 [거절] 이면 닫힘
// 방송인 프로그램·시청자 웹 공통. 열림/닫힘과 대답은 방송인 프로그램이 보낸 state.confirm 을 그대로 따름
(function (root) {
  // opts: { mySide: 'top'|'bottom', onAnswer(yes) }
  function create(opts) {
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.id = 'confirmModal';
    modal.hidden = true;
    // [GIF 버튼] 버튼 안 이모티콘 자리 (방송인 renderer/app.js 의 [GIF 버튼] 주석을 풀면 표시)
    modal.innerHTML = `
      <div class="modal-box confirm">
        <p class="confirm-title">협상을 확정할까요?</p>
        <small class="confirm-note"></small>
        <div class="confirm-actions">
          <button id="confirmNo" class="btn big-btn"><img id="gifCancel" class="btn-gif" alt="" hidden /><span>거절</span></button>
          <button id="confirmYes" class="btn big-btn primary"><img id="gifConfirm" class="btn-gif" alt="" hidden /><span>진행</span></button>
        </div>
        <div class="confirm-who"><span class="me"></span><span class="them"></span></div>
      </div>`;
    document.body.append(modal);
    const yesBtn = modal.querySelector('#confirmYes');
    const noBtn = modal.querySelector('#confirmNo');
    yesBtn.addEventListener('click', () => opts.onAnswer(true));
    noBtn.addEventListener('click', () => opts.onAnswer(false));

    const other = opts.mySide === 'top' ? 'bottom' : 'top';
    const line = (el, who, yes) => {
      el.textContent = `${who}: ${yes ? '진행 ✓' : '고민 중…'}`;
      el.className = `${el.classList[0]} ${yes ? 'yes' : 'wait'}`;
    };

    function render(state) {
      const c = state.confirm;
      modal.hidden = !c;
      if (!c) return;
      line(modal.querySelector('.me'), '나', c[opts.mySide]);
      line(modal.querySelector('.them'), state.names[other] || '상대', c[other]);
      yesBtn.disabled = c[opts.mySide]; // 진행을 눌렀으면 상대를 기다림 (거절은 계속 가능)
    }

    return {
      render,
      setNote: (text) => { modal.querySelector('.confirm-note').textContent = text; },
      isOpen: () => !modal.hidden,
    };
  }

  root.NegoConfirm = { create };
})(typeof self !== 'undefined' ? self : this);

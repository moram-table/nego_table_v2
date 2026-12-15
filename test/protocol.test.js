const test = require('node:test');
const assert = require('node:assert');
const P = require('../web/shared/protocol.js');

test('방 코드는 숫자 4자리', () => {
  assert.strictEqual(P.makeRoomCode(() => 0), '0000');
  assert.strictEqual(P.makeRoomCode(() => 0.99999), '9999');
  assert.strictEqual(P.makeRoomCode(() => 0.0421), '0421');
  assert.ok(P.isRoomCode('1234'));
  assert.ok(!P.isRoomCode('123'));
  assert.ok(!P.isRoomCode('12a4'));
  assert.ok(!P.isRoomCode(' 1234'));
  assert.strictEqual(P.peerIdFor('0421'), 'nego-table-v2-0421');
});

test('빈 상태', () => {
  assert.deepStrictEqual(P.emptyState('이게모람'), {
    names: { top: '', bottom: '이게모람' },
    items: { top: [], bottom: [] },
    checks: { top: false, bottom: false },
    confirm: null,
  });
});

test('채팅 정리: 공백·제어문자 제거, 200자 제한', () => {
  assert.strictEqual(P.cleanChat('  안녕 \n'), '안녕');
  assert.strictEqual(P.cleanChat('a\u0000b\u0007c'), 'abc');
  assert.strictEqual(P.cleanChat('가'.repeat(250)).length, 200);
  assert.strictEqual(P.cleanChat('   '), '');
  assert.strictEqual(P.cleanChat(42), '');
  assert.strictEqual(P.cleanChat('<b>x</b>'), '<b>x</b>'); // 표시는 textContent 로
});

test('시청자 → 방송인 메시지 검사', () => {
  assert.deepStrictEqual(P.parseViewerMessage({ type: 'hello', proto: 1, authCode: 'c', authState: 's' }),
    { type: 'hello', proto: 1, authCode: 'c', authState: 's', guest: false });
  assert.deepStrictEqual(P.parseViewerMessage({ type: 'hello', proto: 1, guest: true }),
    { type: 'hello', proto: 1, authCode: '', authState: '', guest: true });
  assert.deepStrictEqual(P.parseViewerMessage({ type: 'chat', parts: [' 하이 '] }), { type: 'chat', parts: ['하이'] });
  assert.strictEqual(P.parseViewerMessage({ type: 'chat', parts: ['  '] }), null);
  assert.strictEqual(P.parseViewerMessage({ type: 'state', state: {} }), null); // 시청자는 상태를 못 보냄
  assert.strictEqual(P.parseViewerMessage('hello'), null);
  assert.strictEqual(P.parseViewerMessage(null), null);
  assert.strictEqual(P.parseViewerMessage({ type: 'hello', authCode: 'x'.repeat(600) }).authCode, '');
});

test('방송인 → 시청자 메시지 검사', () => {
  const st = P.emptyState('이게모람');
  assert.deepStrictEqual(P.parseHostMessage({ type: 'state', state: st }), { type: 'state', state: st });
  assert.strictEqual(P.parseHostMessage({ type: 'state', state: { names: 1 } }), null);
  assert.deepStrictEqual(P.parseHostMessage({ type: 'welcome', name: '닉' }), { type: 'welcome', name: '닉' });
  assert.deepStrictEqual(P.parseHostMessage({ type: 'reject', reason: '꽉 찼어요' }), { type: 'reject', reason: '꽉 찼어요' });
  assert.deepStrictEqual(
    P.parseHostMessage({ type: 'chat', from: 'viewer', name: '닉', parts: ['안녕'], ts: 5 }),
    { type: 'chat', from: 'viewer', name: '닉', parts: ['안녕'], ts: 5 });
  assert.strictEqual(P.parseHostMessage({ type: 'chat', from: 'hacker', name: 'x', parts: ['y'], ts: 1 }), null);
  assert.strictEqual(P.parseHostMessage({ type: 'nope' }), null);
});

// ---------- 버튼 동작 (방송인 프로그램이 양쪽 버튼을 이 규칙으로 처리) ----------
const LABELS = new Set(['융화재료 200개', '생기 2.1']);
const act = (st, side, a) => P.applyAction(st, side, a, LABELS);
const base = () => P.emptyState('이게모람');

test('추가: 목록에 있는 항목만, 같은 항목은 +1', () => {
  let r = act(base(), 'top', { op: 'add', label: '융화재료 200개' });
  r = act(r.state, 'top', { op: 'add', label: '융화재료 200개' });
  assert.deepStrictEqual(r.state.items.top, [{ label: '융화재료 200개', count: 2 }]);
  assert.strictEqual(act(r.state, 'top', { op: 'add', label: '아무거나' }).changed, false);
});

test('개수: 자기 칸만, 0 이 되면 삭제', () => {
  let r = act(base(), 'bottom', { op: 'add', label: '생기 2.1' });
  r = act(r.state, 'bottom', { op: 'count', index: 0, delta: 1 });
  assert.strictEqual(r.state.items.bottom[0].count, 2);
  r = act(r.state, 'bottom', { op: 'count', index: 0, delta: -1 });
  r = act(r.state, 'bottom', { op: 'count', index: 0, delta: -1 });
  assert.deepStrictEqual(r.state.items.bottom, []);
  assert.strictEqual(act(r.state, 'bottom', { op: 'count', index: 5, delta: 1 }).changed, false);
});

test('항목이 바뀌면 양쪽 체크 해제', () => {
  let r = act(base(), 'top', { op: 'check' });
  assert.strictEqual(r.state.checks.top, true);
  r = act(r.state, 'bottom', { op: 'add', label: '생기 2.1' });
  assert.deepStrictEqual(r.state.checks, { top: false, bottom: false });
});

test('+ 는 초록 깜빡임만', () => {
  const r = act(base(), 'top', { op: 'nudge' });
  assert.deepStrictEqual(r.effects, [{ flash: 'green' }]);
  assert.deepStrictEqual(r.state, base());
});

test('X 는 빨간 깜빡임 + 양쪽 체크 해제 + 확인 팝업 닫기', () => {
  let r = act(base(), 'top', { op: 'check' });
  r = act(r.state, 'bottom', { op: 'check' });
  assert.deepStrictEqual(r.state.confirm, { top: false, bottom: false }); // 둘 다 체크 → 팝업
  r = act(r.state, 'top', { op: 'reject' });
  assert.deepStrictEqual(r.effects, [{ flash: 'red' }]);
  assert.deepStrictEqual(r.state.checks, { top: false, bottom: false });
  assert.strictEqual(r.state.confirm, null);
});

test('확인 팝업: 거절하면 닫히고 거절한 쪽 체크만 해제', () => {
  let r = act(base(), 'top', { op: 'check' });
  r = act(r.state, 'bottom', { op: 'check' });
  r = act(r.state, 'bottom', { op: 'confirm', yes: false });
  assert.strictEqual(r.state.confirm, null);
  assert.deepStrictEqual(r.state.checks, { top: true, bottom: false });
});

test('확인 팝업: 둘 다 진행하면 저장', () => {
  let r = act(base(), 'top', { op: 'check' });
  r = act(r.state, 'bottom', { op: 'check' });
  r = act(r.state, 'top', { op: 'confirm', yes: true });
  assert.deepStrictEqual(r.state.confirm, { top: true, bottom: false });
  assert.deepStrictEqual(r.effects, []);
  r = act(r.state, 'bottom', { op: 'confirm', yes: true });
  assert.deepStrictEqual(r.effects, [{ save: true }]);
  assert.strictEqual(r.state.confirm, null);
  assert.deepStrictEqual(r.state.checks, { top: true, bottom: true }); // 저장 이미지에 체크가 보이도록 유지
});

test('확인 팝업이 떠 있는 동안 추가·개수·체크는 무시', () => {
  let r = act(base(), 'top', { op: 'check' });
  r = act(r.state, 'bottom', { op: 'check' });
  for (const a of [{ op: 'add', label: '생기 2.1' }, { op: 'check' }]) {
    assert.strictEqual(act(r.state, 'top', a).changed, false);
  }
});

test('원래 상태는 바꾸지 않음', () => {
  const st = base();
  act(st, 'top', { op: 'add', label: '생기 2.1' });
  assert.deepStrictEqual(st, base());
});

test('버튼 메시지 검사', () => {
  assert.deepStrictEqual(P.parseViewerMessage({ type: 'act', op: 'add', label: '생기 2.1' }), { type: 'act', op: 'add', label: '생기 2.1' });
  assert.deepStrictEqual(P.parseViewerMessage({ type: 'act', op: 'count', index: 0, delta: -1 }), { type: 'act', op: 'count', index: 0, delta: -1 });
  assert.strictEqual(P.parseViewerMessage({ type: 'act', op: 'count', index: 0, delta: 5 }), null);
  assert.strictEqual(P.parseViewerMessage({ type: 'act', op: 'count', index: -1, delta: 1 }), null);
  assert.deepStrictEqual(P.parseViewerMessage({ type: 'act', op: 'confirm', yes: true }), { type: 'act', op: 'confirm', yes: true });
  assert.strictEqual(P.parseViewerMessage({ type: 'act', op: 'confirm' }), null);
  for (const op of ['nudge', 'reject', 'check', 'menu']) {
    assert.deepStrictEqual(P.parseViewerMessage({ type: 'act', op }), { type: 'act', op });
  }
  assert.strictEqual(P.parseViewerMessage({ type: 'act', op: 'hack' }), null);
  assert.deepStrictEqual(P.parseHostMessage({ type: 'flash', color: 'red' }), { type: 'flash', color: 'red' });
  assert.strictEqual(P.parseHostMessage({ type: 'flash', color: 'blue' }), null);
  assert.deepStrictEqual(P.parseHostMessage({ type: 'menu', categories: [{ label: '심판', items: ['a'] }] }),
    { type: 'menu', categories: [{ label: '심판', items: ['a'] }] });
  assert.strictEqual(P.parseHostMessage({ type: 'menu', categories: [{ label: 1 }] }), null);
  assert.deepStrictEqual(P.parseHostMessage({ type: 'saved', ok: true, text: '저장됨' }), { type: 'saved', ok: true, text: '저장됨' });
  const st = { ...P.emptyState('x'), confirm: { top: true, bottom: false } };
  assert.ok(P.parseHostMessage({ type: 'state', state: st }));
  assert.strictEqual(P.parseHostMessage({ type: 'state', state: { ...st, confirm: { top: 1 } } }), null);
});

// ---------- !추가 명령, 전체 삭제 ----------
test('채팅 명령 !추가', () => {
  assert.deepStrictEqual(P.parseChatCommand('!추가 할모람20분'), { op: 'custom', label: '할모람20분' });
  assert.deepStrictEqual(P.parseChatCommand('  !추가   노래 한 곡  '), { op: 'custom', label: '노래 한 곡' });
  assert.strictEqual(P.parseChatCommand('!추가'), null);
  assert.strictEqual(P.parseChatCommand('!추가    '), null);
  assert.strictEqual(P.parseChatCommand('!추가할모람'), null); // 띄어쓰기 필요
  assert.strictEqual(P.parseChatCommand('안녕 !추가 x'), null);
  assert.strictEqual(P.parseChatCommand('!추가 ' + '가'.repeat(80)).label.length, P.CUSTOM_MAX);
});

test('custom: 목록에 없어도 추가, 같은 이름은 +1, 체크 해제', () => {
  let r = act(base(), 'top', { op: 'check' });
  r = act(r.state, 'top', { op: 'custom', label: '할모람20분' });
  r = act(r.state, 'top', { op: 'custom', label: '할모람20분' });
  assert.deepStrictEqual(r.state.items.top, [{ label: '할모람20분', count: 2 }]);
  assert.strictEqual(r.state.checks.top, false);
  assert.strictEqual(act(r.state, 'top', { op: 'custom', label: '  ' }).changed, false);
});

test('clear: 내 칸 전체 삭제 + 체크 해제, 비어 있으면 그대로', () => {
  let r = act(base(), 'bottom', { op: 'add', label: '생기 2.1' });
  r = act(r.state, 'top', { op: 'add', label: '생기 2.1' });
  r = act(r.state, 'top', { op: 'check' });
  r = act(r.state, 'bottom', { op: 'clear' });
  assert.deepStrictEqual(r.state.items.bottom, []);
  assert.strictEqual(r.state.items.top.length, 1); // 상대 칸은 그대로
  assert.strictEqual(r.state.checks.top, false);
  assert.strictEqual(act(r.state, 'bottom', { op: 'clear' }).changed, false);
});

test('확인 팝업 중에는 custom·clear 무시', () => {
  let r = act(base(), 'top', { op: 'add', label: '생기 2.1' });
  r = act(r.state, 'top', { op: 'check' });
  r = act(r.state, 'bottom', { op: 'check' });
  assert.strictEqual(act(r.state, 'top', { op: 'clear' }).changed, false);
  assert.strictEqual(act(r.state, 'top', { op: 'custom', label: 'x' }).changed, false);
});

test('clear 메시지 검사', () => {
  assert.deepStrictEqual(P.parseViewerMessage({ type: 'act', op: 'clear' }), { type: 'act', op: 'clear' });
  assert.strictEqual(P.parseViewerMessage({ type: 'act', op: 'custom', label: 'x' }), null); // custom 은 채팅 명령으로만
});

// ---------- 이모티콘 ----------
test('채팅: 글자와 이모티콘을 순서대로 섞음', () => {
  const E = (e) => ({ e });
  assert.deepStrictEqual(P.parseViewerMessage({ type: 'chat', parts: ['11 ', E('톨톨_때려쳐'), ' 진짜'] }),
    { type: 'chat', parts: ['11 ', E('톨톨_때려쳐'), ' 진짜'] });
  // 이모티콘만
  assert.deepStrictEqual(P.parseViewerMessage({ type: 'chat', parts: [E('뺙'), E('뺙')] }), { type: 'chat', parts: [E('뺙'), E('뺙')] });
  // 앞뒤 공백 정리, 빈 글자 조각 제거, 붙은 글자 조각 합침
  assert.deepStrictEqual(P.parseViewerMessage({ type: 'chat', parts: ['  ', 'a', 'b ', E('뺙'), '', '  '] }),
    { type: 'chat', parts: ['ab ', E('뺙')] });
  assert.strictEqual(P.parseViewerMessage({ type: 'chat', parts: [] }), null);
  assert.strictEqual(P.parseViewerMessage({ type: 'chat', parts: ['x', E('../a')] }), null); // 이상한 이름
  assert.strictEqual(P.parseViewerMessage({ type: 'chat', parts: 'x' }), null);
  assert.strictEqual(P.parseViewerMessage({ type: 'chat', parts: [{ e: '뺙', x: '<b>' }, 3] }), null);
  assert.strictEqual(P.parseViewerMessage({ type: 'chat', parts: Array(11).fill(E('뺙')) }), null); // 11개
  // 글자는 모두 합쳐 200자까지
  const long = P.parseViewerMessage({ type: 'chat', parts: ['가'.repeat(150), E('뺙'), '나'.repeat(150)] });
  assert.strictEqual(P.chatPlainText(long.parts).replace('[뺙]', '').length, 200);
});

test('채팅 글자만 꺼내기 (명령·기록용)', () => {
  assert.strictEqual(P.chatPlainText(['11 ', { e: '때려쳐' }, ' 진짜']), '11 [때려쳐] 진짜');
  assert.strictEqual(P.chatPlainText(['!추가 할모람']), '!추가 할모람');
  assert.strictEqual(P.chatOnlyText(['!추가 할모람']), '!추가 할모람');
  assert.strictEqual(P.chatOnlyText(['a', { e: '뺙' }]), null); // 이모티콘이 섞이면 명령 아님
});

test('이모티콘 이름 규칙', () => {
  for (const ok of ['초코우유', '톨톨_ㄱㅇㅇ', '쭈욱_왼손', 'abc-1']) assert.ok(P.isEmoteName(ok), ok);
  for (const bad of ['', 'a/b', '..', 'a\\b', 'x'.repeat(41), 'a b']) assert.ok(!P.isEmoteName(bad), bad);
});

test('이모티콘 그림 나눠 보내기 → 다시 합치기', () => {
  const src = 'data:image/gif;base64,' + 'A'.repeat(130000);
  const parts = P.splitEmote('뺙', src);
  assert.ok(parts.length >= 3);
  assert.ok(parts.every((m) => JSON.stringify(m).length < 16000)); // 한 메시지 16KB 미만
  const asm = P.emoteAssembler();
  let done = null;
  parts.slice().reverse().forEach((m) => { // 순서가 섞여도
    const parsed = P.parseHostMessage(m);
    assert.ok(parsed, 'part 검사 통과');
    const r = asm.add(parsed);
    if (r) done = r;
  });
  assert.deepStrictEqual(done, { name: '뺙', src });
});

test('이모티콘 목록·조각 메시지 검사', () => {
  assert.deepStrictEqual(P.parseHostMessage({ type: 'emotes', names: ['뺙', '하'] }), { type: 'emotes', names: ['뺙', '하'] });
  assert.strictEqual(P.parseHostMessage({ type: 'emotes', names: ['a/b'] }), null);
  assert.strictEqual(P.parseHostMessage({ type: 'emote', name: '뺙', i: 0, n: 1, data: 'javascript:alert(1)' }), null);
  assert.strictEqual(P.parseHostMessage({ type: 'emote', name: '뺙', i: 2, n: 1, data: 'data:image/png;base64,AA' }), null);
  // 첫 조각은 그림(data:image/...) 이어야 함
  assert.ok(P.parseHostMessage({ type: 'emote', name: '뺙', i: 0, n: 1, data: 'data:image/png;base64,AA' }));
});

// ---------- 큰 메시지 나눠 보내기 (PeerJS JSON 은 메시지 하나 16KB 까지) ----------
test('큰 메시지는 조각으로 나눴다가 그대로 합침 (한글·이모지 포함)', () => {
  const big = { type: 'menu', categories: [{ label: '심판', items: Array.from({ length: 400 }, (_, i) => `융화재료 ${i}개 역훈지주기 🌰`) }] };
  const parts = P.wireSplit(big);
  assert.ok(parts.length > 1);
  parts.forEach((p) => assert.ok(Buffer.byteLength(JSON.stringify(p)) < 16000, '조각 하나 16KB 미만'));
  const j = P.wireJoiner();
  let out = null;
  parts.forEach((p) => { const r = j.add(p); if (r) out = r; });
  assert.deepStrictEqual(out, big);
});

test('작은 메시지는 그대로', () => {
  const m = { type: 'chat', text: '안녕' };
  assert.deepStrictEqual(P.wireSplit(m), [m]);
});

test('이모티콘 조각도 16KB 미만', () => {
  const parts = P.splitEmote('뺙', 'data:image/gif;base64,' + 'A'.repeat(100000));
  parts.forEach((p) => assert.ok(Buffer.byteLength(JSON.stringify(p)) < 16000));
});

test('이상한 조각은 무시', () => {
  const j = P.wireJoiner();
  assert.strictEqual(j.add({ type: 'wire', id: 'x', i: 5, n: 2, data: 'a' }), null);
  assert.strictEqual(j.add({ type: 'wire', id: 'x', i: 0, n: 1, data: '{망가짐' }), null);
  assert.strictEqual(j.add({ type: 'wire', id: 'y', i: 0, n: 99999, data: '' }), null);
});

test('글꼴 메시지 (방송인 → 시청자)', () => {
  assert.deepStrictEqual(P.parseHostMessage({ type: 'look', font: 'nanum-gothic' }), { type: 'look', font: 'nanum-gothic' });
  assert.strictEqual(P.parseHostMessage({ type: 'look', font: '"; }body{' }), null);
  assert.strictEqual(P.parseHostMessage({ type: 'look' }), null);
});

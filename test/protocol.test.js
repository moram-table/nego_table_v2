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
  assert.deepStrictEqual(P.parseViewerMessage({ type: 'chat', text: ' 하이 ' }), { type: 'chat', text: '하이' });
  assert.strictEqual(P.parseViewerMessage({ type: 'chat', text: '  ' }), null);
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
    P.parseHostMessage({ type: 'chat', from: 'viewer', name: '닉', text: '안녕', ts: 5 }),
    { type: 'chat', from: 'viewer', name: '닉', text: '안녕', ts: 5 });
  assert.strictEqual(P.parseHostMessage({ type: 'chat', from: 'hacker', name: 'x', text: 'y', ts: 1 }), null);
  assert.strictEqual(P.parseHostMessage({ type: 'nope' }), null);
});

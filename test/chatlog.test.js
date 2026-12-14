const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { formatChatLog, uniqueBase } = require('../chatlog.js');

test('채팅 로그 글: 제목·확정 항목·채팅 줄', () => {
  const text = formatChatLog({
    savedAt: new Date(2026, 11, 14, 21, 5, 9),
    names: { top: '모람팬', bottom: '이게모람' },
    items: { top: [{ label: '생기 2.1', count: 2 }], bottom: [] },
    lines: [
      { from: 'system', text: '모람팬 님이 들어왔어요', ts: new Date(2026, 11, 14, 21, 0, 1).getTime() },
      { from: 'viewer', name: '모람팬', text: '안녕하세요', ts: new Date(2026, 11, 14, 21, 0, 5).getTime() },
      { from: 'host', name: '이게모람', text: '어서오세요', ts: new Date(2026, 11, 14, 21, 1, 0).getTime() },
    ],
  });
  assert.strictEqual(text, [
    '협상 테이블 채팅 기록',
    '저장: 2026-12-14 21:05:09',
    '시청자: 모람팬 / 방송인: 이게모람',
    '',
    '[확정 항목]',
    '모람팬: 생기 2.1 × 2',
    '이게모람: (없음)',
    '',
    '[채팅]',
    '[21:00:01] * 모람팬 님이 들어왔어요',
    '[21:00:05] 모람팬: 안녕하세요',
    '[21:01:00] 이게모람: 어서오세요',
    '',
  ].join('\r\n'));
});

test('채팅이 없으면 (채팅 없음)', () => {
  const text = formatChatLog({
    savedAt: new Date(2026, 0, 1), names: { top: '', bottom: 'b' }, items: { top: [], bottom: [] }, lines: [],
  });
  assert.match(text, /\[채팅\]\r\n\(채팅 없음\)/);
});

test('이미지·로그 파일 이름: 둘 다 없는 번호를 같이 씀', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nego-'));
  assert.strictEqual(uniqueBase(dir, 'a'), path.join(dir, 'a'));
  fs.writeFileSync(path.join(dir, 'a.png'), '');
  assert.strictEqual(uniqueBase(dir, 'a'), path.join(dir, 'a_2'));
  fs.writeFileSync(path.join(dir, 'a_2.txt'), ''); // 로그만 있어도 건너뜀
  assert.strictEqual(uniqueBase(dir, 'a'), path.join(dir, 'a_3'));
});

test('시청자별 폴더: 저장 폴더/시청자명 (없으면 만듦)', () => {
  const { viewerFolder } = require('../chatlog.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nego-'));
  const dir = viewerFolder(root, '모람팬');
  assert.strictEqual(dir, path.join(root, '모람팬'));
  assert.ok(fs.statSync(dir).isDirectory());
  assert.strictEqual(viewerFolder(root, '모람팬'), dir); // 이미 있어도 그대로
});

test('채팅 기록: 이모티콘은 넣은 자리에 [이모티콘: 이름]', () => {
  const ts = new Date(2026, 0, 1, 10, 0, 0).getTime();
  const text = formatChatLog({
    savedAt: new Date(2026, 0, 1), names: { top: 'a', bottom: 'b' }, items: { top: [], bottom: [] },
    lines: [
      { from: 'viewer', name: 'a', parts: ['11 ', { e: '때려쳐' }, ' 진짜'], ts },
      { from: 'host', name: 'b', parts: [{ e: '하' }], ts },
      { from: 'system', parts: ['a 님이 들어왔어요'], ts },
    ],
  });
  assert.match(text, /\[10:00:00\] a: 11 \[이모티콘: 때려쳐\] 진짜\r\n/);
  assert.match(text, /\[10:00:00\] b: \[이모티콘: 하\]\r\n/);
  assert.match(text, /\[10:00:00\] \* a 님이 들어왔어요\r\n/);
});

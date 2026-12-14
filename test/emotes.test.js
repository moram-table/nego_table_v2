const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { scanEmotes } = require('../emotes.js');

const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
function folder(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nego-emo-'));
  Object.entries(files).forEach(([f, size]) => fs.writeFileSync(path.join(dir, f), Buffer.alloc(size || 8, 1)));
  return dir;
}

test('gif 먼저, 가나다순. 프로그램 아이콘은 뺌', () => {
  const dir = folder({ '하.png': 0, '뺙.gif': 0, '갈.png': 0, '초코우유.gif': 0, '모람님.png': 0, 'readme.txt': 0 });
  const r = scanEmotes(dir, { skipFile: '모람님.png' });
  assert.deepStrictEqual(r.emotes.map((e) => e.name), ['뺙', '초코우유', '갈', '하']);
  assert.ok(r.emotes[0].src.startsWith('data:image/gif;base64,'));
  assert.ok(r.emotes[2].src.startsWith('data:image/png;base64,'));
  assert.strictEqual(r.dir, dir);
});

test('건너뛴 파일과 이유를 알려줌', () => {
  const dir = folder({ '초코 우유.gif': 0, '큰거.gif': 50, '뺙.png.png': 0, '뺙.gif': 0 });
  const r = scanEmotes(dir, { skipFile: '모람님.png', maxBytes: 20 });
  assert.deepStrictEqual(r.emotes.map((e) => e.name), ['뺙']);
  const why = Object.fromEntries(r.skipped.map((s) => [s.file, s.why]));
  assert.match(why['초코 우유.gif'], /이름/);
  assert.match(why['뺙.png.png'], /이름/);
  assert.match(why['큰거.gif'], /큼/);
});

test('같은 이름이 gif·png 둘 다 있으면 gif 만', () => {
  const dir = folder({ '뺙.gif': 0, '뺙.png': 0 });
  const r = scanEmotes(dir, {});
  assert.deepStrictEqual(r.emotes.map((e) => `${e.name}${e.ext}`), ['뺙.gif']);
});

test('맥에서 온 파일 이름(자모 분리)도 붙여서 읽음', () => {
  const dir = folder({ ['톨톨_눈물'.normalize('NFD') + '.gif']: 0 });
  const r = scanEmotes(dir, {});
  assert.strictEqual(r.emotes[0].name, '톨톨_눈물'); // NFC
});

test('폴더가 없으면 빈 목록 + 오류 안 남', () => {
  const r = scanEmotes(path.join(os.tmpdir(), 'nope-' + Date.now()), {});
  assert.deepStrictEqual(r.emotes, []);
  assert.strictEqual(r.missing, true);
});

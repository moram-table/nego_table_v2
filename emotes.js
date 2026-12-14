// 채팅 이모티콘 읽기 (방송인 프로그램 메인 프로세스)
// 폴더 안의 gif·png 등 전부. 파일 이름(확장자 뺀 것)이 이모티콘 이름
// 순서: gif 먼저, 그다음 png 등 (각각 가나다순). 읽지 못한 파일은 이유와 함께 skipped 로 알려줌
const fs = require('fs');
const path = require('path');
const { isEmoteName } = require('./web/shared/protocol.js');

const MIME = { '.gif': 'image/gif', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

// 결과: { dir, missing, emotes: [{ name, ext, src }], skipped: [{ file, why }] }
function scanEmotes(dir, { skipFile = '', maxBytes = 3 * 1024 * 1024 } = {}) {
  let files;
  try {
    files = fs.readdirSync(dir);
  } catch {
    return { dir, missing: true, emotes: [], skipped: [] };
  }
  const skipped = [];
  const list = [];
  files.forEach((file) => {
    const ext = path.extname(file).toLowerCase();
    if (!MIME[ext] || file.normalize('NFC') === skipFile.normalize('NFC')) return; // 그림 아님 / 프로그램 아이콘
    const name = path.basename(file, path.extname(file)).normalize('NFC'); // 맥에서 온 이름도 한글로 붙임
    if (!isEmoteName(name)) {
      skipped.push({ file, why: '이름에 띄어쓰기·점·특수기호가 있음' });
      return;
    }
    list.push({ file, name, ext });
  });

  list.sort((a, b) => ((b.ext === '.gif') - (a.ext === '.gif')) || a.name.localeCompare(b.name, 'ko'));
  const seen = new Set();
  const emotes = [];
  list.forEach((e) => {
    if (seen.has(e.name)) { skipped.push({ file: e.file, why: '같은 이름이 이미 있음' }); return; }
    try {
      const full = path.join(dir, e.file);
      const size = fs.statSync(full).size;
      if (size > maxBytes) { skipped.push({ file: e.file, why: `파일이 너무 큼 (${(size / 1048576).toFixed(1)}MB)` }); return; }
      const src = `data:${MIME[e.ext]};base64,${fs.readFileSync(full).toString('base64')}`;
      seen.add(e.name);
      emotes.push({ name: e.name, ext: e.ext, src });
    } catch (err) {
      skipped.push({ file: e.file, why: `읽기 실패 (${err.message})` });
    }
  });
  return { dir, missing: false, emotes, skipped };
}

module.exports = { scanEmotes };

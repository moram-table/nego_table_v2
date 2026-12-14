// 협상 확정 때 이미지와 함께 저장하는 채팅 기록·파일 위치 (방송인 프로그램 메인 프로세스)
const fs = require('fs');
const path = require('path');

const p2 = (n) => String(n).padStart(2, '0');
const hms = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

// lines: [{ from: 'host'|'viewer'|'system', name, parts: ['글자', { e: '이모티콘' }, …] (또는 text), ts }]
// 메모장에서 바로 열리도록 줄바꿈은 \r\n
function formatChatLog({ savedAt = new Date(), names, items, lines }) {
  const who = (side) => names[side] || (side === 'top' ? '시청자' : '방송인');
  const itemLine = (side) => {
    const list = items[side] || [];
    return `${who(side)}: ${list.length ? list.map((it) => `${it.label} × ${it.count}`).join(', ') : '(없음)'}`;
  };
  const out = [
    '협상 테이블 채팅 기록',
    `저장: ${ymd(savedAt)} ${hms(savedAt)}`,
    `시청자: ${names.top || '(없음)'} / 방송인: ${names.bottom || '(없음)'}`,
    '',
    '[확정 항목]',
    itemLine('top'),
    itemLine('bottom'),
    '',
    '[채팅]',
  ];
  if (!lines.length) out.push('(채팅 없음)');
  lines.forEach((l) => {
    const t = hms(new Date(l.ts));
    // 글자와 이모티콘을 넣은 순서대로 (이모티콘은 [이모티콘: 이름])
    const parts = l.parts || [l.text || ''];
    const body = parts.map((p) => (typeof p === 'string' ? p : ` [이모티콘: ${p.e}] `)).join('').replace(/ {2,}/g, ' ').trim();
    out.push(l.from === 'system' ? `[${t}] * ${body}` : `[${t}] ${l.name}: ${body}`);
  });
  out.push('');
  return out.join('\r\n');
}

// 같은 이름이 있으면 _2, _3 … (이미지 .png 와 로그 .txt 가 같은 번호를 쓰도록 둘 다 확인)
function uniqueBase(dir, base) {
  const taken = (b) => fs.existsSync(`${b}.png`) || fs.existsSync(`${b}.txt`);
  let full = path.join(dir, base);
  let i = 2;
  while (taken(full)) {
    full = path.join(dir, `${base}_${i}`);
    i += 1;
  }
  return full;
}

// 시청자별 폴더: 저장 폴더/시청자명 (name 은 파일 이름에 쓸 수 있게 정리된 값)
function viewerFolder(root, name) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

module.exports = { formatChatLog, uniqueBase, viewerFolder };

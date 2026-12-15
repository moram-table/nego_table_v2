const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const F = require('../web/shared/fonts.js');

test('글꼴 목록: 기본값 포함, 글꼴 파일(css) 이 모두 있음', () => {
  assert.ok(F.isFontKey(F.DEFAULT));
  assert.ok(!F.isFontKey('없는글꼴'));
  F.FONTS.forEach((f) => {
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'web', 'fonts', `${f.key}.css`)), f.key);
    assert.ok(f.scale >= 1 && f.scale <= 2);
  });
});

test('방송인·시청자 화면이 글꼴 css 를 모두 불러옴', () => {
  const host = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
  const web = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
  F.FONTS.forEach((f) => {
    assert.ok(host.includes(`fonts/${f.key}.css`), `host ${f.key}`);
    assert.ok(web.includes(`fonts/${f.key}.css`), `web ${f.key}`);
  });
});

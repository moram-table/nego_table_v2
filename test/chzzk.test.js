const test = require('node:test');
const assert = require('node:assert');
const { fetchChzzkProfile } = require('../chzzk.js');

// 가짜 fetch: 호출 기록을 남기고 URL 별로 정해둔 응답을 돌려줌
function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push({ url, opts, body: opts.body ? JSON.parse(opts.body) : null });
    const r = routes[url];
    if (!r) throw new Error('unexpected ' + url);
    return { ok: r.status === 200, status: r.status, json: async () => r.json };
  };
  fn.calls = calls;
  return fn;
}

const TOKEN = 'https://openapi.chzzk.naver.com/auth/v1/token';
const ME = 'https://openapi.chzzk.naver.com/open/v1/users/me';
const REVOKE = 'https://openapi.chzzk.naver.com/auth/v1/token/revoke';
const args = { clientId: 'cid', clientSecret: 'sec', code: 'c1', state: 's1' };

test('코드 → 토큰 → 닉네임 → 토큰 폐기', async () => {
  const f = fakeFetch({
    [TOKEN]: { status: 200, json: { code: 200, content: { accessToken: 'AT', tokenType: 'Bearer' } } },
    [ME]: { status: 200, json: { code: 200, content: { channelId: 'ch1', channelName: '모람팬' } } },
    [REVOKE]: { status: 200, json: { code: 200 } },
  });
  const me = await fetchChzzkProfile({ ...args, fetchImpl: f });
  assert.deepStrictEqual(me, { channelId: 'ch1', channelName: '모람팬' });
  assert.deepStrictEqual(f.calls[0].body,
    { grantType: 'authorization_code', clientId: 'cid', clientSecret: 'sec', code: 'c1', state: 's1' });
  assert.strictEqual(f.calls[1].opts.headers.Authorization, 'Bearer AT');
  assert.deepStrictEqual(f.calls[2].body,
    { clientId: 'cid', clientSecret: 'sec', token: 'AT', tokenTypeHint: 'access_token' });
});

test('Secret 이 없으면 바로 실패 (요청 안 보냄)', async () => {
  const f = fakeFetch({});
  await assert.rejects(fetchChzzkProfile({ ...args, clientSecret: '', fetchImpl: f }), /Client Secret/);
  assert.strictEqual(f.calls.length, 0);
});

test('토큰 발급 실패 → 한국어 에러', async () => {
  const f = fakeFetch({ [TOKEN]: { status: 401, json: { code: 401, message: 'INVALID_CLIENT' } } });
  await assert.rejects(fetchChzzkProfile({ ...args, fetchImpl: f }), /치지직 로그인 확인 실패/);
});

test('토큰 폐기가 실패해도 닉네임은 돌려줌', async () => {
  const f = fakeFetch({
    [TOKEN]: { status: 200, json: { content: { accessToken: 'AT' } } },
    [ME]: { status: 200, json: { content: { channelId: 'ch1', channelName: '닉' } } },
    [REVOKE]: { status: 500, json: {} },
  });
  assert.strictEqual((await fetchChzzkProfile({ ...args, fetchImpl: f })).channelName, '닉');
});

test('닉네임이 비어 있으면 실패', async () => {
  const f = fakeFetch({
    [TOKEN]: { status: 200, json: { content: { accessToken: 'AT' } } },
    [ME]: { status: 200, json: { content: { channelId: 'ch1', channelName: '' } } },
    [REVOKE]: { status: 200, json: {} },
  });
  await assert.rejects(fetchChzzkProfile({ ...args, fetchImpl: f }), /닉네임/);
});

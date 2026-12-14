// 치지직 로그인 확인 (방송인 프로그램 메인 프로세스에서만 실행 — Client Secret 은 여기서만 씀)
// 시청자 웹이 받은 인증 코드 → 토큰 발급 → 내 채널 정보(닉네임) 조회 → 토큰 바로 폐기
const API = 'https://openapi.chzzk.naver.com';
const TIMEOUT_MS = 10000;

async function call(fetchImpl, path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetchImpl(API + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(TIMEOUT_MS) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* 본문 없음 */ }
  if (!res.ok) {
    const why = (json && (json.message || json.code)) || res.status;
    throw new Error(`치지직 로그인 확인 실패 (${path}: ${why})`);
  }
  // 치지직 응답은 { code, message, content } 형태
  return (json && json.content) || json || {};
}

async function fetchChzzkProfile({ clientId, clientSecret, code, state, fetchImpl = fetch }) {
  if (!clientId) throw new Error('data/config.json 에 치지직 Client ID 가 없어요');
  if (!clientSecret) throw new Error('data/secret.json 에 치지직 Client Secret 이 없어요');
  if (!code || !state) throw new Error('치지직 로그인 정보가 없어요');

  const token = await call(fetchImpl, '/auth/v1/token', {
    method: 'POST',
    body: { grantType: 'authorization_code', clientId, clientSecret, code, state },
  });
  if (!token.accessToken) throw new Error('치지직 로그인 확인 실패 (토큰 없음)');

  try {
    const me = await call(fetchImpl, '/open/v1/users/me', { token: token.accessToken });
    const channelName = String(me.channelName || '').trim();
    if (!channelName) throw new Error('치지직 닉네임을 가져오지 못했어요');
    return { channelId: String(me.channelId || ''), channelName };
  } finally {
    // 닉네임만 필요하므로 토큰은 바로 폐기 (실패해도 무시)
    call(fetchImpl, '/auth/v1/token/revoke', {
      method: 'POST',
      body: { clientId, clientSecret, token: token.accessToken, tokenTypeHint: 'access_token' },
    }).catch(() => {});
  }
}

module.exports = { fetchChzzkProfile };

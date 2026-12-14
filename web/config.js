// 시청자 웹 설정 (GitHub 에 공개돼도 괜찮은 값만. Client Secret 은 절대 여기 넣지 말 것)
window.NEGO_CONFIG = {
  // 치지직 개발자센터 애플리케이션의 Client ID
  chzzkClientId: '6a9831d6-0e5e-4d5f-a170-69b116e08912',

  // 치지직 로그인 후 돌아올 주소. 비워두면 지금 페이지 주소를 씀
  // (예: https://계정명.github.io/nego_table_v2/ ) — 치지직 개발자센터의 "로그인 리디렉션 URL" 과 똑같아야 함
  redirectUri: '',

  // PeerJS 연결 서버. 비워두면 PeerJS 공개 무료 서버를 씀
  peer: {},
};

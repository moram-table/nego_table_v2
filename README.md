# nego_table v2 — 방송인·시청자 실시간 버전

개인방송용 협상 테이블. 방송인은 **exe**, 시청자는 **웹 페이지**로 들어와 같은 표를 보며 실시간으로 채팅합니다.
위쪽 칸은 시청자(치지직 닉네임 자동 입력), 아래쪽 칸은 방송인(이게모람)입니다.
혼자 쓰는 버전은 [nego_table_v1](https://github.com/moram-table/nego_table_v1) 을 받으세요.

## ⬇ 다운로드 (방송인)

### [nego_table_host.exe 받기 (v2)](../../releases/latest/download/nego_table_host.exe)

설치 없이 더블클릭으로 실행 · Windows 10/11 64비트

> 처음 실행할 때 "Windows의 PC 보호" 창이 뜨면 **추가 정보 → 실행** 을 누르세요.
> exe 옆에 `data/`(설정·항목) 와 `captures/`(저장 이미지) 폴더가 생깁니다.

## 🔗 시청자 접속 주소

**https://moram-table.github.io/nego_table_v2/**  (시청자는 프로그램 설치 없이 이 주소로 들어옵니다)

## 처음 한 번만: 치지직 설정
1. [치지직 개발자센터](https://developers.chzzk.naver.com) 의 내 애플리케이션에서
   - **로그인 리디렉션 URL** 에 시청자 접속 주소를 그대로 등록: `https://moram-table.github.io/nego_table_v2/`
   - **API Scope** 에서 `유저 정보 조회` 사용
2. exe 를 한 번 실행한 뒤 메뉴 **[치지직 > Client Secret 파일 열기]** → `data/secret.json` 에 Client Secret 입력 후 저장
   ```json
   { "chzzkClientSecret": "여기에 Client Secret" }
   ```
   - Client Secret 은 이 파일에만 둡니다. GitHub 에 올라가지 않고(`.gitignore`), exe 안에도 들어가지 않습니다.
   - Client ID 는 `data/config.json` 의 `chzzk.clientId` 와 `web/config.js` 에 들어 있습니다.

## 사용법
1. 방송인: **[서버 열기]** → 오른쪽에 4자리 코드가 생깁니다.
   - 코드는 방송 화면에 보이지 않게 **흐리게** 나옵니다. 코드를 누르면 보이고, 다시 누르면 숨깁니다.
   - 코드를 아는 사람은 누구나 먼저 들어올 수 있으니, 참여할 시청자에게만 알려주세요.
2. 시청자: 접속 주소에서 코드 입력 → **[치지직 로그인하고 접속]** → 치지직 로그인 → 자동으로 입장
   - 닉네임은 방송인 프로그램이 치지직에서 직접 확인해서 넣습니다. 시청자는 바꿀 수 없습니다.
3. 오른쪽 채팅창에서 서로 채팅 (한 번에 200자까지). 새 시청자가 들어오면 이전 채팅은 지워집니다
4. 한 번에 시청자 1명만 들어올 수 있습니다. 다른 사람이 같은 코드로 들어오면 거절됩니다.
5. **[서버 닫기]** 를 누르면 시청자 연결이 끊기고 코드가 사라집니다. 다시 열면 새 코드가 생깁니다.

### 칸 버튼 (추가 / + / X / 체크)
자기 칸의 버튼만 누를 수 있습니다 (상대 칸 버튼은 흐리게 보임). 누른 결과는 양쪽 화면에 똑같이 보입니다.

| 버튼 | 뜻 | 동작 |
|---|---|---|
| **추가** | 항목 넣기 | 항목 선택 팝업 → 카테고리(심판, 로아 등)를 펼쳐 고르면 내 칸에 1개 추가. 같은 항목을 다시 고르면 +1. 시청자도 방송인 PC 의 `data/menu.json`·`judge.json`·`loa.json` 목록에서 고름 |
| **+** | 나는 넣었어, 너도 넣어줘 | 누를 때마다 표 테두리가 양쪽에서 연한 초록으로 깜빡임 |
| **X** | 이 조건이면 거래 안 해 | 누를 때마다 표 테두리가 양쪽에서 빨갛게 깜빡이고, 양쪽 체크가 모두 풀림 |
| **체크** | 이대로 진행할게 | 초록으로 켜짐 / 다시 누르면 꺼짐 |

- 내 칸 항목 옆 `[× 또는 −] [개수] [+]` 로 개수 조절 (1개일 때 × = 삭제)
- 내 칸 오른쪽 위 **전체 삭제**: 확인 없이 바로 내 칸 항목을 모두 지움 (항목이 있을 때만 보임, 저장 이미지에는 안 나옴)
- **채팅 명령 `!추가 내용`**: 목록에 없는 항목을 내 칸에 일회성으로 추가 (예: `!추가 할모람20분`)
  - 방송인·시청자 둘 다 사용 가능. 채팅에는 "○○ 님이 '할모람20분' 추가" 로 표시
  - `data/*.json` 목록에는 저장되지 않음 (계속 쓸 항목은 메뉴 [항목 변경] 에서 추가)
  - 최대 60자, `!추가` 뒤에 띄어쓰기 필요
- 체크한 뒤 어느 쪽이든 항목이 바뀌면 양쪽 체크가 자동으로 풀립니다 (바뀐 조건으로 다시 확인)
- 양쪽 모두 체크하면 **두 사람 모두에게 확인 팝업**이 뜹니다
  - 팝업에 상대가 "고민 중 / 진행" 인지 보임
  - 한 명이라도 **[거절]**(또는 Esc) → 팝업 닫힘, 거절한 사람 체크만 풀림
  - 둘 다 **[진행]** → 방송인 PC 저장 폴더에 저장, 시청자에게도 "저장됐어요" 알림. 저장 뒤 체크는 풀림
    - 시청자별 폴더에 저장: `captures/시청자닉네임/`
    - 표 이미지: `시청자닉네임_YYYY-MM-DD.png`
    - 채팅 기록: 같은 이름의 `.txt` (확정 항목 + 이번 시청자가 들어온 뒤의 채팅 전체, 메모장으로 열림)
    - 같은 날 또 확정하면 `_2`, `_3` 이 붙음
- 시청자가 나가면 시청자 칸(이름·항목)은 비워집니다

### 연결 방식
- 서로를 찾을 때만 PeerJS 무료 공개 서버(`0.peerjs.com`)를 쓰고, 표·채팅 데이터는 두 PC 가 직접 주고받습니다(WebRTC).
- 직접 연결이 안 되는 네트워크에서는 PeerJS 가 무료로 제공하는 중계(TURN)를 거칩니다.
- PeerJS 무료 서버가 멈추면 연결할 수 없습니다. 그때는 `data/config.json` 의 `peer`, `web/config.js` 의 `peer` 에
  다른 PeerJS 서버 주소를 넣으면 됩니다.

### 로그인 없이 확인하기 (테스트용)
- `data/config.json` 의 `chzzk.allowGuest` 를 `true` 로 바꾸고, 시청자 주소 뒤에 `?guest=1` 을 붙이면 로그인 없이 `게스트` 로 들어옵니다.
- 방송 때는 꼭 `false` 로 돌려두세요. (`false` 면 `?guest=1` 로 와도 거절)

## 메뉴 (방송인 프로그램)
- **항목 변경**: 카테고리/항목 추가·수정·삭제·순서 변경 후 [저장]
  - 새 카테고리는 `data/cat_1.json` 같은 파일로 자동 저장
  - `data/*.json` 을 직접 고쳐도 되고, [추가] 팝업을 열 때마다 다시 읽습니다 (시청자 쪽도 바로 반영)
- **저장 폴더**: 저장 폴더 설정 / 열기 / 기본 폴더로 되돌리기
  - 지정한 폴더를 쓸 수 없으면(USB 분리 등) 기본 `captures` 폴더에 저장

## 꾸미기
메뉴 [꾸미기 > 이미지 폴더 열기] 로 `data/img` 폴더를 열고 아래 위치에 넣으면 됩니다. (없으면 그 자리는 비워둠)

| 파일 | 위치 |
|---|---|
| `icon/모람님.png` | 프로그램 아이콘 (빌드할 때 exe 에 고정) |
| `icon/때려쳐.gif` | 협상 확정 팝업의 [거절] 버튼 안 (마우스를 올리면 움직임) ※ |
| `icon/초우마이.gif` | 협상 확정 팝업의 [진행] 버튼 안 (마우스를 올리면 움직임) ※ |
| `back/로딩 배경.gif` | exe 를 열면 처음 보이는 로딩 화면 (오른쪽 아래에 출처 표시) |
| `back/background.png` (jpg, webp, gif 가능) | 메인 화면 배경 — 표가 반투명이라 살짝 비쳐 보임 |

※ 버튼 gif 는 코드에서 꺼져 있을 수 있습니다. `renderer/app.js` 에서 `[GIF 버튼]` 으로 표시된 주석을 풀고 다시 빌드하세요. 파일 이름은 `main.js` 의 `IMAGES` 에서 바꿉니다.

넣거나 바꾼 뒤 메뉴 [꾸미기 > 이미지·테마 다시 불러오기].

표의 투명도와 배경 흐림은 `data/config.json` 의 `theme` 에서 바꿉니다.
```json
"theme": { "panelOpacity": 0.74, "blur": 6 }
```
- `panelOpacity`: 표 불투명도 (0.15 ~ 1, 낮을수록 배경이 잘 보임)
- `blur`: 표 뒤 배경 흐림 정도 (0 ~ 30)

## 로딩 화면과 출처
- exe 를 열면 창이 먼저 뜨고 `로딩 배경.gif` 를 보여준 뒤, 그동안 폴더 생성 등 준비를 하고 메인 화면으로 바뀝니다.
  (최소 1.5초 표시 — `main.js` 의 `LOADING_MIN_MS`)
- 메뉴 [정보]: 이미지·글꼴 출처
- 출처 문구는 `renderer/credits.js` 에서 수정합니다. (목록을 `[]` 로 비우면 그 부분이 팝업에서 빠짐)
- 글꼴(주아, 고운돋움)은 SIL Open Font License 이며, 라이선스 파일은 `data/licenses` 에 함께 배포됩니다.

| 이미지 | 출처 |
|---|---|
| 아이콘 · 이모티콘 (모람님, 때려쳐, 초우마이) | 메주 작가 |
| 로딩 화면 | 봄파카 작가 |

## 다른 PC로 옮기기
exe 만 옮기면 기본 항목으로 시작합니다. 고친 항목과 설정까지 옮기려면 `data` 폴더를 같이 복사하세요.

## 시청자 웹 배포 (GitHub Pages)
1. 저장소 **Settings → Pages → Build and deployment → Source** 를 **GitHub Actions** 로 선택
2. `main` 브랜치에 push 하면 `web/` 폴더가 자동으로 올라갑니다 (Actions 탭의 "시청자 웹 배포")
3. 주소가 `https://moram-table.github.io/nego_table_v2/` 와 다르면 치지직 리디렉션 URL 도 같이 바꾸세요

## 개발

```
npm install
npm start          # 방송인 프로그램 실행
npm test           # 프로토콜·치지직 단위 테스트
npm run e2e        # 내 PC 에서 방송인 ↔ 시청자 연결 테스트 (python playwright 필요)
npm run dist       # dist/nego_table_host.exe 생성
```

브라우저로 화면만 확인: 프로젝트 폴더에서 `npx peerjs --port 9000 --host 127.0.0.1` 과 `python -m http.server 8000` 을 띄우고
- 방송인: `http://localhost:8000/renderer/index.html?peer=localhost:9000`
- 시청자: `http://localhost:8000/web/index.html?peer=localhost:9000&guest=1`

### 폴더 구조
```
main.js        창 생성, 메뉴, 데이터 파일, 이미지·채팅 기록 저장, 치지직 확인 연결
chatlog.js     채팅 기록 .txt 만들기
chzzk.js       치지직 인증 코드 → 닉네임 확인 (Client Secret 사용, 메인 프로세스 전용)
preload.js     화면에서 쓸 기능 연결
renderer/      방송인 화면 (index.html, app.js, loading.html, credits.js)
web/           시청자 웹 = GitHub Pages 로 올라가는 폴더
  index.html, viewer.js, viewer.css, config.js
  shared/      방송인·시청자 공통: protocol.js(메시지·버튼 규칙) net.js(연결) board.js(표) chat.js(채팅)
               picker.js([추가] 팝업) confirm.js(확정 팝업) style.css
  fonts/  vendor/peerjs.min.js
data/          config.json, secret.json(직접 만듦, 올리지 않음), menu.json, judge.json, loa.json …
test/          단위 테스트, e2e.py
```

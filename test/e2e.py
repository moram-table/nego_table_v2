"""방송인 화면(브라우저 미리보기) + 시청자 웹을 실제로 연결해 보는 테스트.

필요: python playwright, node 의 peer 패키지 (npm install 하면 devDependencies 로 설치됨)
실행: npm run e2e   (내 PC 에 PeerJS 서버와 파일 서버를 잠깐 띄움)
"""
import os
import subprocess
import sys
import time
import socket
from playwright.sync_api import sync_playwright, expect

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PEER_BIN = os.environ.get('PEER_BIN') or os.path.join(ROOT, 'node_modules', '.bin', 'peerjs')
SHOTS = os.environ.get('SHOTS', os.path.join(ROOT, 'test', 'shots'))
PEER_PORT, WEB_PORT = 9123, 8123
Q = f'?peer=localhost:{PEER_PORT}'
HOST_URL = f'http://localhost:{WEB_PORT}/renderer/index.html{Q}'
VIEWER_URL = f'http://localhost:{WEB_PORT}/web/index.html{Q}'


def wait_port(port, timeout=15):
    end = time.time() + timeout
    while time.time() < end:
        with socket.socket() as s:
            if s.connect_ex(('127.0.0.1', port)) == 0:
                return
        time.sleep(0.2)
    raise RuntimeError(f'port {port} not ready')


def main():
    os.makedirs(SHOTS, exist_ok=True)
    procs = [
        subprocess.Popen([PEER_BIN, '--port', str(PEER_PORT), '--host', '127.0.0.1'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL),
        subprocess.Popen([sys.executable, '-m', 'http.server', str(WEB_PORT), '-d', ROOT],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL),
    ]
    errors = []
    try:
        wait_port(PEER_PORT)
        wait_port(WEB_PORT)
        with sync_playwright() as pw:
            browser = pw.chromium.launch()

            def page(url, w=1300, h=740):
                ctx = browser.new_context(viewport={'width': w, 'height': h})
                p = ctx.new_page()
                p.on('pageerror', lambda e: errors.append(f'{url}: {e}'))
                p.goto(url)
                return p

            # 1) 방송인: 서버 열기 → 4자리 코드
            host = page(HOST_URL)
            host.click('#openServer')
            expect(host.locator('#roomCode')).to_be_visible(timeout=10000)
            code = host.locator('#roomCode').inner_text()
            assert code.isdigit() and len(code) == 4, code
            expect(host.locator('#roomCode')).to_have_class('conn-code hide-code')  # 처음엔 흐리게
            host.screenshot(path=f'{SHOTS}/1_host_open.png')
            print('방 코드:', code)

            # 1-1) 시청자 웹 [출처]
            cred = page(VIEWER_URL)
            cred.click('#creditsBtn')
            expect(cred.locator('#aboutModal')).to_be_visible()
            expect(cred.locator('#aboutImages')).to_contain_text('메주 작가')
            cred.screenshot(path=f'{SHOTS}/14_viewer_credits.png')
            cred.keyboard.press('Escape')
            expect(cred.locator('#aboutModal')).to_be_hidden()
            cred.context.close()
            print('OK 시청자 출처')

            # 2) 잘못된 코드 → 방을 찾을 수 없음
            lost = page(VIEWER_URL + '&guest=1')
            lost.fill('#codeInput', '0000' if code != '0000' else '1111')
            lost.click('#joinBtn')
            expect(lost.locator('#joinStatus')).to_contain_text('방을 찾을 수 없어요', timeout=20000)
            if os.path.exists(os.path.join(ROOT, 'web', 'img', 'loading.gif')):
                expect(lost.locator('#splash')).to_be_hidden()  # 실패하면 로딩 화면 바로 사라짐
            print('OK 잘못된 코드')

            # 3) 치지직 로그인에서 돌아온 상황 (state 확인 → 자동 접속 → 방송인이 닉네임 확인)
            viewer = page(VIEWER_URL)
            viewer.evaluate(f"""() => {{ sessionStorage.setItem('nego.oauthState', 'S1');
                                          sessionStorage.setItem('nego.room', '{code}'); }}""")
            viewer.goto(VIEWER_URL + '&code=AUTHCODE&state=S1')
            expect(viewer.locator('#inRoom')).to_be_visible(timeout=15000)
            expect(viewer.locator('.bar[data-side="top"] .name')).to_have_text('미리보기시청자')
            expect(viewer.locator('.bar[data-side="bottom"] .name')).to_have_text('이게모람')
            assert 'code=' not in viewer.url, viewer.url  # 주소창에서 인증 코드 지움
            expect(host.locator('.bar[data-side="top"] .name')).to_have_text('미리보기시청자')
            expect(host.locator('#connStatus')).to_contain_text('미리보기시청자')
            print('OK 로그인 후 자동 접속, 닉네임 표시')

            # 4) 버튼: 내 칸만 누를 수 있음
            assert viewer.locator('.bar[data-side="top"] .bar-btn').evaluate_all('bs => bs.every(b => !b.disabled)')
            assert viewer.locator('.bar[data-side="bottom"] .bar-btn').evaluate_all('bs => bs.every(b => b.disabled)')
            assert host.locator('.bar[data-side="bottom"] .bar-btn').evaluate_all('bs => bs.every(b => !b.disabled)')
            assert host.locator('.bar[data-side="top"] .bar-btn').evaluate_all('bs => bs.every(b => b.disabled)')
            assert viewer.locator('.bar[data-side="top"] .bar-btn').count() == 4
            print('OK 버튼 4개, 내 칸만 활성')

            # 5) 채팅 양방향, HTML 은 글자 그대로
            viewer.fill('.chat-input', '안녕하세요 <b>굵게</b>')
            viewer.press('.chat-input', 'Enter')
            expect(host.locator('.chat-msg.viewer').last).to_contain_text('안녕하세요 <b>굵게</b>')
            expect(viewer.locator('.chat-msg.viewer').last).to_contain_text('미리보기시청자')
            assert host.locator('.chat-msg.viewer b').count() == 0
            host.fill('.chat-input', '어서오세요')
            host.press('.chat-input', 'Enter')
            expect(viewer.locator('.chat-msg.host').last).to_contain_text('이게모람어서오세요')
            print('OK 채팅')

            # 5-0) 이모티콘: 입력칸 커서 자리에 글자와 섞어서 넣기 (그림은 방송인 PC 에서 나눠서 옴)
            ORDER = """el => [...el.childNodes].map(n => n.nodeName === 'IMG' ? '[' + n.dataset.emote + ']'
                       : (n.classList && n.classList.contains('who')) ? '' : n.textContent).join('')"""
            viewer.click('.emote-btn')
            expect(viewer.locator('.emote-panel')).to_be_visible()
            expect(viewer.locator('.emote-pick')).to_have_count(3)
            viewer.wait_for_function("""() => [...document.querySelectorAll('.emote-panel img')]
                .every(i => i.complete && i.naturalWidth > 0)""", timeout=15000)
            viewer.click('.chat-input')
            viewer.keyboard.type('11 ')
            viewer.click('.emote-pick img[data-emote="뺙"]')
            viewer.click('.emote-pick img[data-emote="큰그림"]')
            viewer.keyboard.type(' 진짜')
            expect(viewer.locator('.chat-input img')).to_have_count(2)  # 입력칸 안에 그림
            viewer.keyboard.press('Backspace')  # 글자처럼 지워짐
            viewer.keyboard.press('Backspace')
            viewer.keyboard.press('Backspace')  # ' 진짜' 다 지움
            viewer.keyboard.press('Backspace')  # 큰그림 지움
            expect(viewer.locator('.chat-input img')).to_have_count(1)
            viewer.keyboard.type(' 진짜')
            viewer.screenshot(path=f'{SHOTS}/16_viewer_inline_input.png')
            viewer.keyboard.press('Enter')
            last = host.locator('.chat-msg.viewer').last
            expect(last.locator('img.chat-emote')).to_have_count(1)
            assert last.evaluate(ORDER) == '11 [뺙] 진짜', last.evaluate(ORDER)
            expect(viewer.locator('.chat-msg.viewer').last.locator('img.chat-emote')).to_have_count(1)  # 돌아온 메시지 기다림
            assert viewer.locator('.chat-msg.viewer').last.evaluate(ORDER) == '11 [뺙] 진짜'
            expect(viewer.locator('.chat-input')).to_have_text('')
            # 글자 맨 앞에 끼워 넣기 + 큰 그림이 제대로 도착했는지
            viewer.click('.chat-input')
            viewer.keyboard.type('뒤')
            viewer.keyboard.press('Home')
            viewer.click('.emote-btn')
            viewer.click('.emote-pick img[data-emote="큰그림"]')
            viewer.keyboard.press('Enter')
            expect(host.locator('.chat-msg.viewer').last.locator('img')).to_have_count(1)
            assert host.locator('.chat-msg.viewer').last.evaluate(ORDER) == '[큰그림]뒤'
            expect(viewer.locator('.chat-msg.viewer').last.locator('img[data-emote="큰그림"]')).to_have_count(1)
            assert viewer.locator('.chat-msg.viewer').last.locator('img[data-emote="큰그림"]').evaluate('i => i.naturalWidth') == 200
            # 방송인: 글 없이 이모티콘만
            host.click('.emote-btn')
            host.click('.emote-pick img[data-emote="초코우유"]')
            host.click('.chat-form button[type=submit]')
            expect(viewer.locator('.chat-msg.host').last.locator('img[data-emote="초코우유"]')).to_have_count(1)
            viewer.screenshot(path=f'{SHOTS}/11_viewer_emotes.png')
            viewer.click('.emote-btn')
            expect(viewer.locator('.emote-credit')).to_have_text('이모티콘 · 메주 작가')
            viewer.keyboard.press('Escape')
            print('OK 이모티콘 (입력칸에 섞어 넣기, 목록 아래 출처)')

            # 5-0-1) 글꼴: 방송인이 바꾸면 시청자 화면도 같이
            FONT = "() => getComputedStyle(document.documentElement).getPropertyValue('--font-body')"
            assert 'Jua' in viewer.evaluate(FONT), viewer.evaluate(FONT)  # 기본 = 주아
            host.evaluate("() => { font = NegoFonts.applyFont('dongle'); sendViewer({ type: 'look', font }); }")
            viewer.wait_for_function(f"() => ({FONT})().includes('Dongle')", timeout=5000)
            assert 'Dongle' in host.evaluate(FONT)
            viewer.screenshot(path=f'{SHOTS}/19_viewer_font_dongle.png')
            host.evaluate("() => { font = NegoFonts.applyFont('jua'); sendViewer({ type: 'look', font }); }")
            viewer.wait_for_function(f"() => ({FONT})().includes('Jua')", timeout=5000)
            print('OK 글꼴 바꾸기 → 시청자도 적용')

            # 5-1) [추가]: 시청자가 방송인 목록에서 고름 → 양쪽에 표시
            TOP = '.items[data-side="top"]'
            BOT = '.items[data-side="bottom"]'
            def btn(p, side, kind):
                p.click(f'.bar[data-side="{side}"] .bar-btn.{kind}')
            btn(viewer, 'top', 'add')
            expect(viewer.locator('#pickerModal')).to_be_visible(timeout=5000)
            viewer.click('.acc-head >> text=로아')
            viewer.click('.acc-item >> text=생기 2.1 (도약여부 톱톱단픽)')
            expect(host.locator(f'{TOP} .row')).to_have_count(1)
            expect(host.locator(f'{TOP} .row .count')).to_have_text('× 1')
            expect(viewer.locator(f'{TOP} .row .counter span')).to_have_text('1')  # 내 칸은 카운터
            viewer.click(f'{TOP} .row .counter button[data-kind="plus"]')
            expect(host.locator(f'{TOP} .row .count')).to_have_text('× 2')
            btn(host, 'bottom', 'add')
            host.click('.acc-head >> text=심판')
            host.click('.acc-item >> text=융화재료 200개 역훈지주기')
            expect(viewer.locator(f'{BOT} .row .count')).to_have_text('× 1')
            print('OK 추가 / 개수')

            # 5-2) [+] 초록, [X] 빨강 깜빡임 (양쪽)
            btn(host, 'bottom', 'plus')
            expect(viewer.locator('#board')).to_have_class('board flash-green', timeout=3000)
            expect(host.locator('#board')).to_have_class('board flash-green')
            viewer.screenshot(path=f'{SHOTS}/7_viewer_flash_green.png')
            expect(viewer.locator('#board')).to_have_class('board', timeout=5000)
            # 체크한 뒤 X → 빨강 + 체크 해제
            btn(host, 'bottom', 'check')
            expect(viewer.locator('.bar[data-side="bottom"] .bar-btn.check')).to_have_class('bar-btn check on')
            btn(viewer, 'top', 'x')
            expect(host.locator('#board')).to_have_class('board flash-red', timeout=3000)
            expect(viewer.locator('#board')).to_have_class('board flash-red')
            host.screenshot(path=f'{SHOTS}/8_host_flash_red.png')
            expect(host.locator('.bar[data-side="bottom"] .bar-btn.check')).to_have_class('bar-btn check')
            print('OK 깜빡임, X 로 체크 해제')

            # 5-3) 체크 후 항목이 바뀌면 체크 해제
            btn(viewer, 'top', 'check')
            expect(host.locator('.bar[data-side="top"] .bar-btn.check')).to_have_class('bar-btn check on')
            host.click(f'{BOT} .row .counter button[data-kind="plus"]')
            expect(host.locator('.bar[data-side="top"] .bar-btn.check')).to_have_class('bar-btn check')
            print('OK 항목 바뀌면 체크 해제')

            # 5-4) 둘 다 체크 → 양쪽 확인 팝업 → 거절
            btn(viewer, 'top', 'check'); btn(host, 'bottom', 'check')
            expect(viewer.locator('#confirmModal')).to_be_visible(timeout=5000)
            expect(host.locator('#confirmModal')).to_be_visible()
            host.click('#confirmNo')
            expect(viewer.locator('#confirmModal')).to_be_hidden(timeout=5000)
            expect(host.locator('.bar[data-side="bottom"] .bar-btn.check')).to_have_class('bar-btn check')
            expect(host.locator('.bar[data-side="top"] .bar-btn.check')).to_have_class('bar-btn check on')
            print('OK 확인 팝업 거절')

            # 5-5) 다시 체크 → 둘 다 진행 → 저장
            btn(host, 'bottom', 'check')
            expect(viewer.locator('#confirmModal')).to_be_visible(timeout=5000)
            viewer.click('#confirmYes')
            expect(host.locator('#confirmModal .them')).to_contain_text('진행', timeout=5000)
            expect(viewer.locator('#confirmYes')).to_be_disabled()
            host.screenshot(path=f'{SHOTS}/9_host_confirm.png')
            host.click('#confirmYes')
            expect(host.locator('#toast')).to_contain_text('저장됨', timeout=5000)
            expect(viewer.locator('#toast')).to_contain_text('저장됐어요', timeout=5000)
            expect(viewer.locator('#confirmModal')).to_be_hidden()
            expect(host.locator('.bar[data-side="top"] .bar-btn.check')).to_have_class('bar-btn check')
            print('OK 둘 다 진행 → 저장')

            # 5-6) 내 칸 마지막 개 × → 삭제
            viewer.click(f'{TOP} .row .counter button >> nth=0')  # 2 → 1
            viewer.click(f'{TOP} .row .counter button >> nth=0')  # 1 → 삭제
            expect(host.locator(f'{TOP} .row')).to_have_count(0)
            print('OK 항목 삭제')

            # 5-7) 채팅 명령 !추가 (목록에 없는 항목을 일회성으로)
            viewer.fill('.chat-input', '!추가 할모람20분')
            viewer.press('.chat-input', 'Enter')
            expect(host.locator(f'{TOP} .row .label')).to_have_text(['할모람20분'])
            expect(host.locator('.chat-msg.system').last).to_contain_text("'할모람20분' 추가")
            expect(viewer.locator('.chat-msg.system').last).to_contain_text("'할모람20분' 추가")
            assert host.locator('.chat-msg.viewer', has_text='!추가').count() == 0  # 명령은 채팅으로 안 보임
            host.fill('.chat-input', '!추가 노래 한 곡')
            host.press('.chat-input', 'Enter')
            expect(viewer.locator(f'{BOT} .row .label')).to_contain_text(['노래 한 곡'])
            print('OK !추가 명령')

            # 5-8) 전체 삭제: 내 칸에만 있고, 누르면 바로 비움
            expect(viewer.locator('.clear-btn[data-side="top"]')).to_be_visible()
            assert viewer.locator('.clear-btn[data-side="bottom"]').count() == 0
            assert host.locator('.clear-btn[data-side="top"]').count() == 0
            viewer.screenshot(path=f'{SHOTS}/10_viewer_clear.png')
            viewer.click('.clear-btn[data-side="top"]')
            expect(host.locator(f'{TOP} .row')).to_have_count(0)
            expect(viewer.locator('.clear-btn[data-side="top"]')).to_be_hidden()
            expect(viewer.locator(f'{BOT} .row')).not_to_have_count(0)  # 상대 칸은 그대로
            print('OK 전체 삭제')

            # 6) 두 번째 시청자는 거절, 첫 시청자 유지
            second = page(VIEWER_URL + '&guest=1')
            second.fill('#codeInput', code)
            second.click('#joinBtn')
            expect(second.locator('#joinStatus')).to_contain_text('이미 다른 시청자가', timeout=15000)
            expect(host.locator('.bar[data-side="top"] .name')).to_have_text('미리보기시청자')
            print('OK 두 번째 시청자 거절')

            host.screenshot(path=f'{SHOTS}/2_host_chat.png')
            viewer.screenshot(path=f'{SHOTS}/3_viewer_chat.png')

            # 7) 시청자가 탭을 닫음 → 방송인 쪽 이름 비우고 알림
            viewer.context.close()
            expect(host.locator('.chat-msg.system').last).to_contain_text('나갔어요', timeout=20000)
            expect(host.locator('.bar[data-side="top"] .name')).to_have_text('')
            print('OK 시청자 나감 감지')

            # 8) state 가 다르면 접속 안 함
            bad = page(VIEWER_URL)
            bad.evaluate(f"() => {{ sessionStorage.setItem('nego.oauthState', 'S1'); sessionStorage.setItem('nego.room', '{code}'); }}")
            bad.goto(VIEWER_URL + '&code=X&state=EVIL')
            expect(bad.locator('#joinStatus')).to_contain_text('로그인 정보가 맞지 않아요')
            expect(bad.locator('#inRoom')).to_be_hidden()
            print('OK state 불일치 거부')

            # 9) 게스트로 다시 들어온 뒤 방송인이 서버 닫기 → 시청자 끊김
            g = page(VIEWER_URL + '&guest=1')
            g.fill('#codeInput', code)
            g.click('#joinBtn')
            if os.path.exists(os.path.join(ROOT, 'web', 'img', 'loading.gif')):
                # 접속 로딩 화면: [접속] 누르면 바로 뜨고, 연결 후 2초쯤 지나 사라짐
                expect(g.locator('#splash')).to_be_visible(timeout=2000)
                expect(g.locator('#splashCredit')).to_have_text('로딩 화면 · 봄파카 작가')
                g.screenshot(path=f'{SHOTS}/21_viewer_connect_splash.png')
                t0 = time.time()
                expect(g.locator('#splash')).to_be_hidden(timeout=8000)
                print('OK 접속 로딩 화면 (%.1f초 뒤 사라짐)' % (time.time() - t0))
            expect(g.locator('#inRoom')).to_be_visible(timeout=15000)
            expect(host.locator('.bar[data-side="top"] .name')).to_have_text('게스트')
            # 새 사람이 들어오면 이전 채팅은 지워지고 입장 메시지만
            expect(host.locator('.chat-msg')).to_have_count(1)
            expect(host.locator('.chat-msg')).to_contain_text('게스트 님이 들어왔어요')
            expect(g.locator('.chat-msg')).to_have_count(1)
            print('OK 새 시청자 → 채팅 초기화')
            g.screenshot(path=f'{SHOTS}/4_viewer_guest.png')
            host.click('#closeServer')
            expect(g.locator('#joinForm')).to_be_visible(timeout=15000)
            expect(g.locator('#joinStatus')).to_contain_text('끊겼')
            expect(host.locator('#openServer')).to_be_visible()
            print('OK 서버 닫기')

            g.screenshot(path=f'{SHOTS}/5_viewer_join.png')
            browser.close()
    finally:
        for p in procs:
            p.terminate()
    if errors:
        print('페이지 오류:', *errors, sep='\n')
        sys.exit(1)
    print('전부 통과')


if __name__ == '__main__':
    main()

// 메인 프로세스: 창 생성, 메뉴, 데이터 파일 읽기/쓰기, 이미지 저장, 치지직 로그인 확인 (방송인용 v2)
const { app, BrowserWindow, ipcMain, shell, Menu, dialog } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const fs = require('fs');
const { fetchChzzkProfile } = require('./chzzk');
const { formatChatLog, uniqueBase, viewerFolder } = require('./chatlog');
const { scanEmotes } = require('./emotes');
const NegoFonts = require('./web/shared/fonts.js');

const ROOT = __dirname; // 앱 코드 위치 (exe 안에서는 읽기 전용)
const ICON_FILE = path.join(ROOT, 'data', 'img', 'icon', '모람님.png');

// 데이터/캡처 폴더 위치
// - npm start 로 실행: 프로젝트 폴더
// - exe 로 실행: exe 파일이 있는 폴더 (직접 수정할 수 있도록)
const BASE_DIR = app.isPackaged
  ? (process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(process.execPath))
  : ROOT;
const DATA_DIR = path.join(BASE_DIR, 'data');
const IMG_DIR = path.join(DATA_DIR, 'img');
const DEFAULT_DATA_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'default-data')
  : DATA_DIR;
const DEFAULT_SAVE_DIR = 'captures';

// 화면에서 쓰는 이미지 (data/img 안)
// [GIF 버튼] 확정 팝업 버튼 안 이모티콘 파일 이름. 다른 파일을 쓰려면 여기 이름만 바꾸면 됨
// (버튼에 표시하는 코드는 renderer/app.js, renderer/index.html 의 [GIF 버튼] 부분에서 켜고 끔)
// 경로는 data/img 기준
const IMAGES = {
  cancel: 'icon/때려쳐.gif',   // [취소] 버튼
  confirm: 'icon/초우마이.gif', // [확정] 버튼
};
// 로딩 화면 배경 (exe 를 열자마자 보이는 화면)
const LOADING_IMAGE = 'back/로딩 배경.gif';
const LOADING_MIN_MS = 3000;     // 로딩 그림이 화면에 뜬 뒤 최소 이 시간(ms)만큼 보여줌 (출처를 읽을 수 있게)
const LOADING_WAIT_MAX_MS = 5000; // 그림이 늦게 뜨더라도 이 시간 넘게는 기다리지 않음
// 메인 화면 배경 (선택). 앞에 있는 것부터 찾아서 처음 있는 걸 씀
const BACKGROUND_FILES = ['png', 'jpg', 'jpeg', 'webp', 'gif']
  .flatMap((ext) => [`back/background.${ext}`, `background.${ext}`]);

let win = null;

// ---------- 데이터 파일 ----------
function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
  } catch (err) {
    console.error(`[data] ${file} 읽기 실패:`, err.message);
    return fallback;
  }
}

function writeJson(file, data) {
  fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(data, null, 2) + '\n', 'utf8');
}

const readConfig = () => readJson('config.json', {});

// 치지직 Client Secret 은 config.json 이 아니라 data/secret.json 에 따로 보관
// (GitHub 에 올라가지 않게 .gitignore 에 들어 있고, exe 를 만들 때도 안에 넣지 않음)
const SECRET_FILE = path.join(DATA_DIR, 'secret.json');
function ensureSecretFile() {
  if (fs.existsSync(SECRET_FILE)) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(SECRET_FILE, JSON.stringify({ chzzkClientSecret: '' }, null, 2) + '\n', 'utf8');
}
const readSecret = () => String(readJson('secret.json', {}).chzzkClientSecret || '').trim();
const setConfig = (patch) => writeJson('config.json', { ...readConfig(), ...patch });

// exe 첫 실행 때 data 폴더(img 포함)를 기본 파일로 채운다. 이미 있는 파일은 건드리지 않음.
function ensureDataDir() {
  if (DEFAULT_DATA_DIR === DATA_DIR) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.cpSync(DEFAULT_DATA_DIR, DATA_DIR, { recursive: true, force: false, errorOnExist: false });

  // 예전 config.json 에 새 설정 항목이 없으면 추가
  try {
    const defaults = JSON.parse(fs.readFileSync(path.join(DEFAULT_DATA_DIR, 'config.json'), 'utf8'));
    const current = readConfig();
    const missing = Object.keys(defaults).filter((k) => !(k in current));
    if (missing.length) {
      missing.forEach((k) => { current[k] = defaults[k]; });
      writeJson('config.json', current);
    }
  } catch (err) {
    console.error('[data] config.json 업데이트 실패:', err.message);
  }
}

// data/img 안의 이미지를 화면에 넘길 수 있게 data URL 로 읽기 (없으면 null)
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
function imageDataUrl(file) {
  // 예전 위치(data/img 바로 아래)에 둔 파일도 찾아줌
  const candidates = [path.join(IMG_DIR, file), path.join(IMG_DIR, path.basename(file))];
  const full = candidates.find((f) => fs.existsSync(f));
  const mime = MIME[path.extname(file).toLowerCase()];
  if (!mime || !full) return null;
  return `data:${mime};base64,${fs.readFileSync(full).toString('base64')}`;
}

// ---------- 채팅 이모티콘 ----------
// data/img/icon 안의 gif·png 전부 (프로그램 아이콘 모람님.png 는 뺌). 자세한 규칙은 emotes.js
const EMOTE_DIR = path.join(IMG_DIR, 'icon');

// 로딩 배경 파일 위치: exe 옆 data/img 에 있으면 그걸, 없으면(첫 실행) exe 안의 기본 파일
function loadingImagePath() {
  const candidates = [path.join(IMG_DIR, LOADING_IMAGE), path.join(DEFAULT_DATA_DIR, 'img', LOADING_IMAGE)];
  return candidates.find((f) => fs.existsSync(f)) || null;
}

// ---------- 저장 ----------
function todayString() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 파일명에 쓸 수 없는 문자 제거
// (폴더 이름으로도 쓰므로 윈도우가 싫어하는 끝의 점·공백, CON 같은 예약 이름도 피함)
function sanitize(name) {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .trim()
    .replace(/[. ]+$/, '');
  if (!cleaned) return '협상';
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(cleaned) ? `_${cleaned}` : cleaned;
}

// 저장 폴더: config.json 의 saveDir (절대경로 또는 exe 기준 상대경로)
// 지정한 폴더를 쓸 수 없으면(드라이브 분리 등) 기본 captures 폴더로 대체
function captureDir() {
  const dir = path.resolve(BASE_DIR, readConfig().saveDir || DEFAULT_SAVE_DIR);
  try {
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  } catch (err) {
    console.error('[capture] 저장 폴더 사용 불가:', dir, err.message);
    const fallback = path.resolve(BASE_DIR, DEFAULT_SAVE_DIR);
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}

const toast = (msg) => win && win.webContents.send('app:toast', msg);

async function chooseSaveDir() {
  const result = await dialog.showOpenDialog(win, {
    title: '저장 폴더 선택',
    defaultPath: captureDir(),
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return;
  setConfig({ saveDir: result.filePaths[0] });
  toast(`저장 폴더: ${result.filePaths[0]}`);
}

// 지금 고른 채팅·항목 글꼴 (없거나 모르는 값이면 기본)
function currentFont() {
  const key = ((readConfig().theme || {}).font) || NegoFonts.DEFAULT;
  return NegoFonts.isFontKey(key) ? key : NegoFonts.DEFAULT;
}

// ---------- 창 / 메뉴 ----------
function buildMenu() {
  // 로딩 중에는 메뉴를 눌러도 무시
  const send = (channel) => () => { if (appReady) win.webContents.send(channel); };
  const template = [
    { label: '항목 변경', click: send('menu:editItems') },
    {
      label: '저장 폴더',
      submenu: [
        { label: '저장 폴더 설정...', click: chooseSaveDir },
        { label: '저장 폴더 열기', click: () => shell.openPath(captureDir()) },
        { type: 'separator' },
        {
          label: '기본 폴더로 되돌리기',
          click: () => {
            setConfig({ saveDir: DEFAULT_SAVE_DIR });
            toast(`저장 폴더: ${captureDir()}`);
          },
        },
      ],
    },
    {
      label: '꾸미기',
      submenu: [
        { label: '이미지 폴더 열기 (data/img)', click: () => { fs.mkdirSync(IMG_DIR, { recursive: true }); shell.openPath(IMG_DIR); } },
        { label: '이미지·테마 다시 불러오기', click: send('app:reloadImages') },
        { type: 'separator' },
        {
          // 채팅·항목 글꼴. 고르면 바로 바뀌고 시청자 화면에도 적용 (data/config.json 의 theme.font 에 저장)
          label: '글꼴',
          submenu: NegoFonts.FONTS.map((f) => ({
            label: f.label,
            type: 'radio',
            checked: currentFont() === f.key,
            click: () => {
              const cfg = readConfig();
              setConfig({ theme: { ...(cfg.theme || {}), font: f.key } });
              if (appReady) win.webContents.send('theme:font', f.key);
            },
          })),
        },
      ],
    },
  ];
  template.push({
    label: '치지직',
    submenu: [
      {
        label: 'Client Secret 파일 열기 (data/secret.json)',
        click: () => { ensureSecretFile(); shell.openPath(SECRET_FILE); },
      },
    ],
  });
  template.push({ label: '정보', click: send('menu:about') });
  if (!app.isPackaged) {
    template.push({ label: '개발자 도구', click: () => win.webContents.toggleDevTools() });
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

let appReady = false; // 로딩이 끝나 메인 화면이 뜬 뒤에만 메뉴가 동작

function createWindow() {
  win = new BrowserWindow({
    // 16:9 (메뉴바 뺀 화면 기준). 왼쪽 표 + 오른쪽 채팅(330)
    width: 1344,
    height: 756,
    useContentSize: true,  // 메뉴바를 뺀 화면 크기 기준
    resizable: false,      // 창 크기 고정
    maximizable: false,
    show: false,           // 로딩 화면이 그려진 뒤에 보여줌 (흰 화면 깜빡임 방지)
    title: 'nego_table',
    backgroundColor: '#efe2cc',
    icon: fs.existsSync(ICON_FILE) ? ICON_FILE : undefined,
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  buildMenu();
  // 창이 다른 페이지로 넘어가거나 새 창을 여는 것 차단
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

// 1) 로딩 화면부터 띄움 (이 시점엔 아직 data 폴더를 건드리지 않음)
function showLoading() {
  const img = loadingImagePath();
  const query = img ? { img: pathToFileURL(img).href } : {};
  return new Promise((resolve) => {
    win.once('ready-to-show', () => {
      win.show();
      resolve();
    });
    win.loadFile(path.join(ROOT, 'renderer', 'loading.html'), { query });
  });
}

// 2) 로딩 화면이 보이는 동안 폴더 생성 등 준비 → 3) 메인 화면으로 전환
async function startApp() {
  createWindow();
  // 로딩 그림이 실제로 화면에 뜨면 loading.js 가 'loading:shown' 을 보냄 → 그때부터 2초
  const shown = new Promise((resolve) => {
    ipcMain.once('loading:shown', () => resolve(Date.now()));
    setTimeout(() => resolve(Date.now()), LOADING_WAIT_MAX_MS);
  });
  await showLoading();

  // 로딩 화면이 실제로 그려질 틈을 준 뒤 무거운 작업 시작
  await new Promise((r) => setTimeout(r, 50));
  try {
    ensureDataDir();
    ensureSecretFile();
  } catch (err) {
    console.error('[data] 준비 실패:', err);
  }

  const shownAt = await shown; // 그림이 뜬 순간 (데이터 준비는 그동안 같이 진행)
  const wait = LOADING_MIN_MS - (Date.now() - shownAt);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));

  await win.loadFile(path.join(ROOT, 'renderer', 'index.html'));
  appReady = true;
}

// ---------- IPC ----------
// 설정 + 메뉴(아코디언) 데이터. 팝업을 열 때마다 다시 읽으므로
// judge.json / loa.json 을 고치면 재시작 없이 반영된다.
ipcMain.handle('data:load', () => {
  const menu = readJson('menu.json', []);
  const categories = menu.map((cat) => ({
    label: cat.label,
    file: cat.file,
    items: readJson(cat.file, []),
  }));
  return { config: readConfig(), categories };
});

// 시청자가 보낸 치지직 인증 코드 → 닉네임 확인
// Client ID: data/config.json 의 chzzk.clientId / Client Secret: data/secret.json (화면 쪽에는 절대 넘기지 않음)
ipcMain.handle('chzzk:profile', async (event, { code, state }) => {
  const { clientId } = readConfig().chzzk || {};
  try {
    const me = await fetchChzzkProfile({ clientId, clientSecret: readSecret(), code, state });
    return { ok: true, name: me.channelName };
  } catch (err) {
    console.error('[chzzk]', err.message);
    return { ok: false, error: err.message };
  }
});

// 결과: { dir(실제로 읽은 폴더), missing, emotes: [{ name, src }], skipped: [{ file, why }] }
ipcMain.handle('emotes:load', () => {
  const r = scanEmotes(EMOTE_DIR, { skipFile: path.basename(ICON_FILE) });
  if (r.skipped.length) console.error('[emote] 건너뜀:', r.skipped);
  return { ...r, emotes: r.emotes.map(({ name, src }) => ({ name, src })) };
});

ipcMain.handle('app:info', () => ({ name: 'nego_table', version: app.getVersion() }));

// 꾸미기 이미지: 취소/확정 옆 gif, 배경 (없는 건 null)
ipcMain.handle('images:load', () => {
  const background = BACKGROUND_FILES.map(imageDataUrl).find(Boolean) || null;
  return {
    cancel: imageDataUrl(IMAGES.cancel),
    confirm: imageDataUrl(IMAGES.confirm),
    background,
  };
});

// 항목 변경 창에서 저장: menu.json + 카테고리별 파일을 다시 씀
ipcMain.handle('data:save', (event, categories) => {
  const used = new Set();
  const newFileName = () => {
    let i = 1;
    while (used.has(`cat_${i}.json`) || fs.existsSync(path.join(DATA_DIR, `cat_${i}.json`))) i += 1;
    return `cat_${i}.json`;
  };

  const menu = categories.map((cat) => {
    let file = /^[\w-]+\.json$/.test(cat.file || '') ? cat.file : null;
    if (!file || used.has(file) || ['config.json', 'menu.json'].includes(file)) file = newFileName();
    used.add(file);

    const items = [...new Set(cat.items.map((s) => String(s).trim()).filter(Boolean))];
    writeJson(file, items);
    return { label: String(cat.label).trim() || '이름 없음', file };
  });
  writeJson('menu.json', menu);
  return { ok: true };
});

// 렌더러가 넘겨준 영역(rect)을 캡처해 PNG 로 저장 + 같은 이름의 .txt 로 채팅 기록 저장
// 위치: 저장 폴더/시청자이름/시청자이름_YYYY-MM-DD.png / .txt (같은 이름이 있으면 _2, _3 …)
ipcMain.handle('capture:save', async (event, { rect, name, log }) => {
  const image = await win.webContents.capturePage({
    x: Math.floor(rect.x),
    y: Math.floor(rect.y),
    width: Math.ceil(rect.width),
    height: Math.ceil(rect.height),
  });
  const who = sanitize(name);
  let dir;
  try {
    dir = viewerFolder(captureDir(), who);
  } catch (err) {
    console.error('[capture] 시청자 폴더 만들기 실패:', err.message);
    dir = captureDir(); // 폴더를 못 만들면 저장 폴더에 바로 저장
  }
  const base = uniqueBase(dir, `${who}_${todayString()}`);
  const file = `${base}.png`;
  fs.writeFileSync(file, image.toPNG());

  let logFile = null;
  if (log) {
    try {
      logFile = `${base}.txt`;
      // 앞의 \ufeff: 오래된 메모장에서도 한글이 깨지지 않게
      fs.writeFileSync(logFile, '\ufeff' + formatChatLog({ ...log, savedAt: new Date() }), 'utf8');
    } catch (err) {
      console.error('[capture] 채팅 기록 저장 실패:', err.message);
      logFile = null;
    }
  }
  return { file, logFile };
});

app.whenReady().then(startApp);
app.on('window-all-closed', () => app.quit());

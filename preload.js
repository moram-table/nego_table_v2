// 렌더러(화면)에서 쓸 수 있는 기능만 골라서 노출
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadData: () => ipcRenderer.invoke('data:load'),
  loadImages: () => ipcRenderer.invoke('images:load'),
  loadEmotes: () => ipcRenderer.invoke('emotes:load'),
  loadingShown: () => ipcRenderer.send('loading:shown'), // 로딩 그림이 화면에 뜸
  onFont: (callback) => ipcRenderer.on('theme:font', (event, key) => callback(key)),
  saveData: (categories) => ipcRenderer.invoke('data:save', categories),
  chzzkProfile: (code, state) => ipcRenderer.invoke('chzzk:profile', { code, state }),
  saveCapture: (rect, name, log) => ipcRenderer.invoke('capture:save', { rect, name, log }),
  onEditItems: (callback) => ipcRenderer.on('menu:editItems', () => callback()),
  onReloadImages: (callback) => ipcRenderer.on('app:reloadImages', () => callback()),
  onToast: (callback) => ipcRenderer.on('app:toast', (_e, msg) => callback(msg)),
  onAbout: (callback) => ipcRenderer.on('menu:about', () => callback()),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
});

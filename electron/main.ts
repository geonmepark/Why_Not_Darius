import {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  shell,
  ipcMain,
  dialog,
  protocol,
  net,
  screen,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { autoUpdater } from 'electron-updater';
import { LcuWatcher } from './lcu/watcher';
import { normalizeDraft, redactIdentifiers } from './lcu/normalize';
import { carryOver, normalizeProfile } from './lcu/profile';
import { lcuGet } from './lcu/rest';
import { readPool, writePool } from './storage/pool';
import { readMatchups, writeMatchups } from './storage/matchups';
import { capturePending, emptyMatchups, resolvePending } from './lcu/matchups';
import { getCountersPath, isCountersFile, readCounters, writeCounters } from './storage/counters';
import { readSettings, writeSettings } from './storage/settings';
import type {
  AppSettings,
  AutoUpdateStatus,
  CountersFile,
  CountersIoResult,
  MatchupsFile,
  PlayerData,
  PoolFile,
} from './api-types';
import type {
  DraftState,
  LcuCredentials,
  LcuSnapshot,
  LcuStatusEvent,
  ProfilePart,
} from './lcu/types';

/**
 * 앱 이름을 명시하지 않으면 dev 는 Electron 기본값을, 설치본은 빌드 설정값을 쓴다.
 * 두 경로가 갈리면 저장 데이터가 따라오지 못하므로 여기서 못 박는다.
 * userData 경로에 들어가는 값이라 공백 없는 형태를 쓴다 (표시 이름은 Wanatda). 이름을 바꿔도 이 값은 그대로 둔다 — 바꾸면 저장 데이터를 못 찾는다.
 */
app.setName('why-not-dari');

/**
 * 락이 없으면 다시 실행할 때마다 창·트레이·LCU 워처가 하나씩 더 생긴다.
 * 락은 userData 경로 기준이라 위의 setName 뒤에 잡아야 한다.
 * 두 번째 실행은 바로 종료하고, 먼저 떠 있던 인스턴스가 second-instance 를 받아 창을 띄운다.
 */
const hasInstanceLock = app.requestSingleInstanceLock();
if (!hasInstanceLock) app.quit();

/**
 * app.getVersion() 은 dev 에서 Electron 자체 버전(41.x)을 돌려준다 — 앱 이름과 같은 이유로
 * package.json 이 앱 패키지로 로드되지 않기 때문이다. 업데이트 비교의 기준값이므로
 * 두 모드에서 같은 값이 나오도록 package.json 에서 직접 읽는다.
 *
 * 경로는 이 파일이 out/ 과 public/ 을 찾을 때 쓰는 것과 같은 __dirname 기준이다.
 * dev 는 dist-electron/../package.json, 패키징 후는 app.asar/package.json 이 된다.
 * (app.getAppPath() 는 dev 에서 dist-electron 을 가리켜 쓸 수 없다.)
 */
function readAppVersion(): string {
  const file = path.join(__dirname, '../package.json');
  try {
    const pkg = JSON.parse(fs.readFileSync(file, 'utf-8')) as { version?: string };
    if (pkg.version) return pkg.version;
    console.error(`[app] package.json 에 version 이 없습니다: ${file}`);
  } catch (err) {
    console.error(`[app] 버전을 읽지 못했습니다: ${file}`, err);
  }
  return app.getVersion();
}

const isDev = !app.isPackaged;
const NEXT_DEV_URL = 'http://localhost:8157';

/**
 * 정적 export 된 페이지는 자산을 절대경로(/_next/...)로 참조한다. file:// 에서는
 * 그 슬래시가 드라이브 루트로 해석돼 전부 404 가 되고, 결국 JS 가 하나도 로드되지
 * 않아 앱이 껍데기만 뜬다. out/ 을 루트로 삼는 스킴을 등록해 해결한다.
 */
const APP_SCHEME = 'app';
const APP_ORIGIN = `${APP_SCHEME}://bundle`;
const OUT_DIR = path.join(__dirname, '../out');

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
]);

function registerAppProtocol(): void {
  protocol.handle(APP_SCHEME, (request) => {
    const { pathname } = new URL(request.url);
    let filePath = path.join(OUT_DIR, decodeURIComponent(pathname));

    // trailingSlash 로 내보낸 라우트는 디렉토리 + index.html 형태다
    if (!path.extname(filePath)) filePath = path.join(filePath, 'index.html');

    // out/ 밖을 가리키는 경로는 거부한다
    if (!filePath.startsWith(OUT_DIR)) {
      return new Response('Forbidden', { status: 403 });
    }
    return net.fetch(pathToFileURL(filePath).toString());
  });
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let watcher: LcuWatcher | null = null;

/**
 * 워처는 창이 뜬 직후 연결되지만, 렌더러(Next 페이지)는 몇 초 뒤에야 리스너를 등록한다.
 * 그 사이 푸시된 이벤트는 유실되므로 마지막 상태를 들고 있다가 렌더러가 요청할 때 돌려준다.
 */
const snapshot: LcuSnapshot = { status: 'disconnected', draft: null };

let settings: AppSettings = { autoShow: true, alwaysOnTop: true, dockRight: false };

/** 연결된 동안의 LCU 자격증명 — REST 조회에 쓴다 */
let credentials: LcuCredentials | null = null;
let player: PlayerData = { profile: null, matchups: [] };
let pool: PoolFile = { version: 1, pinned: {}, excluded: [] };
let matchups: MatchupsFile = emptyMatchups();

/** 기록이 바뀌었을 때만 쓴다. 쓰기 실패는 기록 하나를 잃는 것 — 앱은 계속 돈다 */
function saveMatchups(next: MatchupsFile): void {
  matchups = next;
  player = { ...player, matchups: next.games };
  try {
    writeMatchups(next);
  } catch (err) {
    console.error('[matchups] 저장 실패', err);
  }
}

const appIconPath = path.join(__dirname, '../public/icons/app-icon.png');

function showMainWindow(): void {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 480,
    height: 700,
    alwaysOnTop: false, // 개발 중엔 false, 필요 시 true로 변경
    resizable: true,
    icon: appIconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL(`${NEXT_DEV_URL}/app`);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadURL(`${APP_ORIGIN}/app/index.html`);
  }

  // 창 닫기 → 트레이로 숨기기 (앱 종료 아님)
  mainWindow.on('close', (e) => {
    e.preventDefault();
    mainWindow?.hide();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

function createTray(): void {
  const icon = nativeImage.createFromPath(appIconPath);
  tray = new Tray(
    icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }),
  );

  tray.setToolTip('Wanatda');

  const menu = Menu.buildFromTemplate([
    {
      label: '열기',
      click: showMainWindow,
    },
    { type: 'separator' },
    {
      label: '종료',
      click: () => {
        mainWindow?.removeAllListeners('close');
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);

  tray.on('click', () => {
    if (mainWindow?.isVisible()) {
      mainWindow.hide();
    } else {
      showMainWindow();
    }
  });
}

function publishDraft(draft: DraftState | null): void {
  snapshot.draft = draft;
  mainWindow?.webContents.send('lcu:draft', draft);
}

function getDiagnosticsDir(): string {
  return path.join(app.getPath('userData'), 'data', 'diagnostics');
}

const lastDiagnosticsKey: Record<string, string> = {};

/**
 * 롤 패치로 LCU 형식이 바뀌어 일부를 못 읽었을 때, 고칠 수 있도록 원본을 남긴다.
 * 세션 이벤트는 초당 여러 번 오므로 같은 고장은 챔프 선택 한 번에 한 번만 쓴다.
 * 소환사를 특정할 수 있는 값은 지우고 저장한다 — 사용자가 이 파일을 그대로 보내도 된다.
 */
function recordDiagnostics(
  name: 'lcu-session' | 'lcu-profile',
  raw: unknown,
  degraded: string[],
): void {
  const key = degraded.join(',');
  if (key === lastDiagnosticsKey[name]) return;
  lastDiagnosticsKey[name] = key;
  console.error(`[lcu] ${name} 읽지 못한 묶음:`, key);
  try {
    const dir = getDiagnosticsDir();
    fs.mkdirSync(dir, { recursive: true });
    const report = {
      recordedAt: new Date().toISOString(),
      appVersion: readAppVersion(),
      degraded,
      response: redactIdentifiers(raw),
    };
    fs.writeFileSync(
      path.join(dir, `${name}-latest.json`),
      `${JSON.stringify(report, null, 2)}\n`,
      'utf-8',
    );
  } catch (err) {
    console.error('[lcu] 진단 파일 저장 실패', err);
  }
}

const DOCK_WIDTH = 320;
const DOCK_HEIGHT = 700;

/** 챔프 선택에 들어오기 전 창 상태 — 끝나면 그대로 되돌린다 */
let beforeChampSelect: {
  bounds: Electron.Rectangle;
  alwaysOnTop: boolean;
  shown: 'hidden' | 'minimized' | null; // 우리가 띄웠으면 원래 상태, 아니면 null
  docked: boolean;
} | null = null;

function enterChampSelect(): void {
  if (!mainWindow || beforeChampSelect) return;
  const win = mainWindow;
  const prev = !win.isVisible() ? 'hidden' : win.isMinimized() ? 'minimized' : null;
  beforeChampSelect = {
    bounds: win.getBounds(),
    alwaysOnTop: win.isAlwaysOnTop(),
    shown: settings.autoShow ? prev : null,
    docked: settings.dockRight,
  };

  if (settings.dockRight) {
    const area = screen.getDisplayMatching(beforeChampSelect.bounds).workArea;
    const height = Math.min(DOCK_HEIGHT, area.height);
    win.setBounds({
      x: area.x + area.width - DOCK_WIDTH,
      y: area.y + Math.round((area.height - height) / 2),
      width: DOCK_WIDTH,
      height,
    });
  }
  if (settings.alwaysOnTop) win.setAlwaysOnTop(true);
  // 롤 클라이언트의 포커스(채팅 입력 등)를 뺏지 않는다. restore() 는 창을 활성화하므로 쓰지 않는다
  if (beforeChampSelect.shown) win.showInactive();
}

function exitChampSelect(): void {
  if (!mainWindow || !beforeChampSelect) return;
  const prev = beforeChampSelect;
  beforeChampSelect = null;
  mainWindow.setAlwaysOnTop(prev.alwaysOnTop);
  if (prev.docked) mainWindow.setBounds(prev.bounds);
  if (prev.shown === 'hidden') mainWindow.hide();
  if (prev.shown === 'minimized') mainWindow.minimize();
}

function publishPlayer(): void {
  mainWindow?.webContents.send('player:data', player);
}

/** 진단용으로 목록 앞부분만 남긴다 — 전적 전체를 파일로 남기지 않는다 */
const head = (v: unknown) => (Array.isArray(v) ? v.slice(0, 2) : v);

/**
 * 숙련도·최근 전적·보유 챔피언을 읽는다. 연결 직후엔 LCU 가 덜 떠서 전부 실패할 수 있어
 * 전부 실패면 15초 간격으로 두 번 더 시도한다. 일부만 실패하면 그 표시만 숨긴다.
 */
async function refreshProfile(attempt = 0): Promise<void> {
  const creds = credentials;
  if (!creds) return;
  const [mastery, history, owned] = await Promise.all([
    lcuGet(creds, '/lol-champion-mastery/v1/local-player/champion-mastery'),
    lcuGet(
      creds,
      '/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=49',
    ),
    lcuGet(creds, '/lol-champions/v1/owned-champions-minimal'),
  ]);
  if (credentials !== creds) return; // 그 사이 끊겼거나 다시 연결됨
  const body = (r: Awaited<ReturnType<typeof lcuGet>>) =>
    r.ok && r.status === 200 ? r.body : undefined;
  const responses = { mastery: body(mastery), history: body(history), owned: body(owned) };
  const fresh = normalizeProfile(responses);

  if (fresh.degraded.length === 3 && attempt < 2 && !player.profile) {
    setTimeout(() => void refreshProfile(attempt + 1), 15_000);
    return;
  }
  const unanswered = (Object.keys(responses) as ProfilePart[]).filter(
    (part) => responses[part] === undefined,
  );
  const profile = carryOver(player.profile, fresh, unanswered);
  // 진단 파일은 응답은 왔는데 형식이 틀린 묶음만 — 일시 오류는 남기지 않는다
  const formatBroken = profile.degraded.filter((part) => !unanswered.includes(part));
  if (formatBroken.length > 0) {
    const h = responses.history as { games?: { games?: unknown } } | undefined;
    recordDiagnostics(
      'lcu-profile',
      {
        mastery: head(responses.mastery),
        history: h?.games?.games ? head(h.games.games) : responses.history,
        owned: head(responses.owned),
      },
      formatBroken,
    );
  }
  player = { ...player, profile };
  // 전적을 제대로 읽었을 때만 대기 기록의 승패를 찾는다
  if (!profile.degraded.includes('history')) {
    const resolved = resolvePending(matchups, profile.games, Date.now());
    if (resolved.changed) saveMatchups(resolved.file);
  }
  publishPlayer();
}

function registerPlayerIpc(): void {
  ipcMain.handle('player:get', (): PlayerData => player);
  ipcMain.handle('pool:get', (): PoolFile => pool);
  ipcMain.handle('pool:set', (_e, raw: unknown): PoolFile => {
    pool = writePool(raw);
    return pool;
  });
}

function registerSettingsIpc(): void {
  ipcMain.handle('settings:get', (): AppSettings => settings);
  ipcMain.handle('settings:set', (_e, patch: unknown): AppSettings => {
    // 실패하면 invoke 가 reject 되어 렌더러가 저장 실패를 알린다
    settings = writeSettings(settings, patch);
    return settings;
  });
  ipcMain.handle('diagnostics:reveal', async (): Promise<void> => {
    const dir = getDiagnosticsDir();
    if (fs.existsSync(dir)) await shell.openPath(dir);
    else shell.showItemInFolder(getCountersPath());
  });
}

function startWatcher(): void {
  watcher = new LcuWatcher((event) => {
    switch (event.type) {
      case 'connected': {
        credentials = event.credentials;
        setTimeout(() => void refreshProfile(), 3_000);
        snapshot.status = 'connected';
        const payload: LcuStatusEvent = { status: 'connected' };
        mainWindow?.webContents.send('lcu:status', payload);
        break;
      }

      case 'disconnected': {
        credentials = null;
        snapshot.status = 'disconnected';
        snapshot.draft = null;
        const payload: LcuStatusEvent = { status: 'disconnected' };
        mainWindow?.webContents.send('lcu:status', payload);
        exitChampSelect();
        break;
      }

      case 'champ-select': {
        const draft = normalizeDraft(event.session);
        if (draft.degraded.length > 0)
          recordDiagnostics('lcu-session', event.session, draft.degraded);
        publishDraft(draft);
        enterChampSelect();
        break;
      }

      case 'champ-select-end': {
        // 내 픽이 확정된 채로 끝났으면 게임 후 승패를 붙일 대기 기록으로 남긴다
        const pending = capturePending(snapshot.draft, Date.now());
        if (pending) saveMatchups({ ...matchups, pending });
        publishDraft(null);
        lastDiagnosticsKey['lcu-session'] = '';
        exitChampSelect();
        break;
      }

      case 'gameflow': {
        // 전적 반영이 늦을 수 있어 조금 뒤 한 번, 1분 뒤 한 번 더 읽는다
        if (event.phase === 'EndOfGame') {
          setTimeout(() => void refreshProfile(), 5_000);
          setTimeout(() => void refreshProfile(), 60_000);
        }
        // 새 챔프 선택 직전에도 읽는다 — 앞 판의 대기 기록을 이번 판이 덮기 전에 확정하고,
        // 선픽 추천이 쓸 보유 챔피언·전적도 최신으로
        if (event.phase === 'ChampSelect') void refreshProfile();
        break;
      }

      case 'error':
        console.error('[LcuWatcher]', event.message);
        break;
    }
  });

  watcher.start();
}

/** 트레이에 며칠씩 상주할 수 있어 시작 시 한 번으로는 부족하다 — 요청 1건이라 부담은 없다 */
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

let updateStatus: AutoUpdateStatus = {
  state: process.platform === 'win32' && app.isPackaged ? 'pending' : 'unsupported',
};

function setUpdateStatus(status: AutoUpdateStatus): void {
  updateStatus = status;
  mainWindow?.webContents.send('app:update-status', status);
}

/**
 * GitHub Release 의 latest.yml 을 보고 새 버전을 백그라운드로 받아둔다.
 * 설치는 앱이 종료될 때(autoInstallOnAppQuit) — 게임 중에 앱이 재시작되는 일은 없다.
 */
function startAutoUpdate(): void {
  if (updateStatus.state === 'unsupported') return;

  autoUpdater.on('update-downloaded', (info) => {
    setUpdateStatus({ state: 'downloaded', version: info.version });
  });
  autoUpdater.on('error', (err) => {
    console.error('[updater]', err);
    // 이미 받아둔 업데이트는 그대로 종료 시 설치되므로 안내를 바꾸지 않는다
    if (updateStatus.state !== 'downloaded') setUpdateStatus({ state: 'error' });
  });

  const check = () => {
    if (updateStatus.state === 'downloaded') return;
    autoUpdater.checkForUpdates().catch((err) => console.error('[updater]', err));
  };
  check();
  setInterval(check, UPDATE_CHECK_INTERVAL_MS);
}

function exportFileName(): string {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `why-not-dari-counters-${today}.json`;
}

function registerCountersIpc(): void {
  ipcMain.handle('counters:read', (): CountersFile => readCounters());

  ipcMain.handle('counters:path', (): string => getCountersPath());

  ipcMain.handle('counters:write', (_e, data: unknown): { ok: boolean; message?: string } => {
    if (!isCountersFile(data))
      return { ok: false, message: '저장하려는 데이터 형식이 올바르지 않습니다.' };
    try {
      writeCounters(data);
      return { ok: true };
    } catch (err) {
      console.error('[counters] 저장 실패', err);
      return { ok: false, message: String(err) };
    }
  });

  ipcMain.handle('counters:reveal', (): void => {
    shell.showItemInFolder(getCountersPath());
  });

  ipcMain.handle('counters:export', async (_e, data: unknown): Promise<CountersIoResult> => {
    if (!isCountersFile(data))
      return { status: 'error', message: '내보낼 데이터 형식이 올바르지 않습니다.' };

    const result = await dialog.showSaveDialog({
      title: '카운터픽 내보내기',
      defaultPath: exportFileName(),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { status: 'canceled' };

    try {
      fs.writeFileSync(result.filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
      return { status: 'ok', filePath: result.filePath, data };
    } catch (err) {
      return { status: 'error', message: String(err) };
    }
  });

  // 파일을 읽어 돌려주기만 한다 — 적용 여부(덮어쓰기/병합)는 렌더러가 결정한다
  ipcMain.handle('counters:import', async (): Promise<CountersIoResult> => {
    const result = await dialog.showOpenDialog({
      title: '카운터픽 가져오기',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    const filePath = result.filePaths[0];
    if (result.canceled || !filePath) return { status: 'canceled' };

    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      if (!isCountersFile(parsed)) {
        return { status: 'error', message: '카운터픽 파일 형식이 아닙니다.' };
      }
      return { status: 'ok', filePath, data: parsed };
    } catch (err) {
      return { status: 'error', message: `파일을 읽지 못했습니다: ${String(err)}` };
    }
  });
}

// 락을 못 잡은 인스턴스는 종료 중이다 — 창·트레이·워처를 만들지 않는다
if (hasInstanceLock) {
  app.on('second-instance', showMainWindow);

  app.whenReady().then(() => {
    if (!isDev) registerAppProtocol();

    ipcMain.handle('lcu:get-snapshot', (): LcuSnapshot => snapshot);
    ipcMain.handle('app:get-version', (): string => readAppVersion());
    ipcMain.handle('app:get-update-status', (): AutoUpdateStatus => updateStatus);
    registerCountersIpc();
    settings = readSettings();
    registerSettingsIpc();
    pool = readPool();
    matchups = readMatchups();
    player = { ...player, matchups: matchups.games };
    registerPlayerIpc();

    app.dock?.setIcon(appIconPath);
    createWindow();
    createTray();
    startWatcher();
    startAutoUpdate();
  });
}

// 창이 모두 닫혀도 트레이로 상주 — 종료하지 않음
app.on('window-all-closed', () => {
  // 아무것도 하지 않음 (macOS 포함)
});

app.on('before-quit', () => {
  watcher?.stop();
});

app.on('activate', showMainWindow);

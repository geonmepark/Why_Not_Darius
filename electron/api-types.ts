import type { DraftState, LcuSnapshot, LcuStatusEvent, PlayerProfile, Position } from './lcu/types';

export type {
  DraftPart,
  DraftSlot,
  DraftState,
  LcuSnapshot,
  LcuStatus,
  LcuStatusEvent,
  PlayerProfile,
  Position,
  ProfilePart,
  RecentGame,
} from './lcu/types';

/** userData/data/pool.json — 라인별로 내가 고정·제외한 챔피언 (LCU 숫자 키) */
export interface PoolFile {
  version: 1;
  pinned: Partial<Record<Position, string[]>>;
  excluded: string[];
}

/** 한 판의 매치업 기록 (Phase 4). 맞라인은 렌더러가 상대 픽·포지션으로 추정한다 */
export interface MatchupRecord {
  gameId: number;
  /** epoch ms */
  at: number;
  myChampion: string;
  myPosition: Position | null;
  enemies: string[];
  /** 상대 포지션을 LCU 가 줬다면 enemies 와 같은 순서, 아니면 null */
  enemyPositions: (Position | null)[];
  win: boolean;
}

/** 챔프 선택이 끝날 때 남기는 대기 기록 — 게임 후 전적에서 승패를 찾으면 MatchupRecord 가 된다 */
export type PendingMatchup = Omit<MatchupRecord, 'gameId' | 'win'>;

/** userData/data/matchups.json */
export interface MatchupsFile {
  version: 1;
  pending: PendingMatchup | null;
  games: MatchupRecord[];
}

/** 계정 데이터 + 매치업 기록. 계정 데이터를 아직 못 읽었으면 profile 은 null */
export interface PlayerData {
  profile: PlayerProfile | null;
  matchups: MatchupRecord[];
}

/** 상대 챔피언 DDragon id("Aatrox") → 카운터픽 id 배열 (최대 3개) */
export type CounterMap = Record<string, string[]>;

/** userData/counters.json 의 내용 */
export interface CountersFile {
  version: number;
  counters: CounterMap;
}

/** 내보내기/가져오기 결과 — 사용자가 다이얼로그를 취소할 수 있다 */
export type CountersIoResult =
  | { status: 'ok'; filePath: string; data: CountersFile }
  | { status: 'canceled' }
  | { status: 'error'; message: string };

/**
 * Windows 설치본만 자동 업데이트한다. macOS 는 서명·공증 없이는 업데이트를 적용할 수 없어
 * 기존처럼 릴리스 페이지로 안내한다.
 * - unsupported: dev 실행이거나 macOS — 수동 안내
 * - pending: 확인·다운로드 중이거나 이미 최신
 * - downloaded: 받아둠, 앱을 종료하면 설치된다
 * - error: 자동 업데이트 실패 — 수동 안내로 되돌린다
 */
export type AutoUpdateStatus =
  | { state: 'unsupported' | 'pending' | 'error' }
  | { state: 'downloaded'; version: string };

/** userData/data/settings.json */
export interface AppSettings {
  /** 챔프 선택에 들어오면 트레이에 숨어 있던 창을 띄운다 (포커스는 뺏지 않음) */
  autoShow: boolean;
  /** 챔프 선택 중에만 항상 위 */
  alwaysOnTop: boolean;
  /** 챔프 선택 중에만 화면 오른쪽 끝 320px 로 붙인다. 기본은 꺼짐(자유 배치) */
  dockRight: boolean;
}

export type ElectronApi = {
  onLcuStatus: (cb: (event: LcuStatusEvent) => void) => () => void;
  /** 챔프 선택 상태. 선택이 끝나면 null */
  onLcuDraft: (cb: (draft: DraftState | null) => void) => () => void;
  /** 푸시 이벤트를 놓친 렌더러(늦은 마운트/리로드)가 현재 상태를 복구하는 경로 */
  getSnapshot: () => Promise<LcuSnapshot>;

  readCounters: () => Promise<CountersFile>;
  writeCounters: (data: CountersFile) => Promise<{ ok: boolean; message?: string }>;
  exportCounters: (data: CountersFile) => Promise<CountersIoResult>;
  importCounters: () => Promise<CountersIoResult>;
  /** 저장 파일을 탐색기/파인더에서 보여준다 */
  revealCountersFile: () => Promise<void>;
  getCountersPath: () => Promise<string>;

  /** 설치된 앱 버전 — 최신 릴리즈와 비교해 업데이트 배너를 띄우는 데 쓴다 */
  getAppVersion: () => Promise<string>;
  getAutoUpdateStatus: () => Promise<AutoUpdateStatus>;
  onAutoUpdateStatus: (cb: (status: AutoUpdateStatus) => void) => () => void;

  getPlayerData: () => Promise<PlayerData>;
  onPlayerData: (cb: (data: PlayerData) => void) => () => void;
  getPool: () => Promise<PoolFile>;
  setPool: (pool: PoolFile) => Promise<PoolFile>;

  getSettings: () => Promise<AppSettings>;
  setSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  /** LCU 형식이 바뀌어 일부를 못 읽었을 때 남긴 진단 파일 폴더를 연다 */
  revealDiagnostics: () => Promise<void>;
};

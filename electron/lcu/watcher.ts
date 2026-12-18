import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import { resolveLeagueInstallDir, resolveLeagueLockfilePath } from './resolve-lockfile';
import { authHeader, readCredentials } from './rest';
import type { LcuCredentials } from './types';

type WatcherEvent =
  | { type: 'connected'; credentials: LcuCredentials }
  | { type: 'disconnected' }
  /** 세션 원본 — 형식 검증과 정리는 normalizeDraft 가 한다 */
  | { type: 'champ-select'; session: unknown }
  | { type: 'champ-select-end' }
  /** None / Lobby / ChampSelect / InProgress / EndOfGame ... */
  | { type: 'gameflow'; phase: string }
  | { type: 'error'; message: string };

const CHAMP_SELECT_EVENT = 'OnJsonApiEvent_lol-champ-select_v1_session';
const GAMEFLOW_EVENT = 'OnJsonApiEvent_lol-gameflow_v1_gameflow-phase';

export class LcuWatcher {
  /** 생성자로 넘어온 고정 경로 — 테스트/수동 지정용. 없으면 매번 자동 탐색한다. */
  private readonly lockfileOverride: string | null;
  private fsWatcher: fs.FSWatcher | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private ws: WebSocket | null = null;
  private stopped = false;

  constructor(
    private readonly emit: (event: WatcherEvent) => void,
    lockfilePath?: string,
  ) {
    this.lockfileOverride = lockfilePath ?? null;
  }

  /** 롤이 실행 중일 때만 락파일이 존재한다 — 매 확인마다 새로 찾는다(설치 경로 변경 대응) */
  private currentLockfilePath(): string | null {
    if (this.lockfileOverride) {
      return fs.existsSync(this.lockfileOverride) ? this.lockfileOverride : null;
    }
    return resolveLeagueLockfilePath();
  }

  start(): void {
    this.stopped = false;
    this.checkAndConnect();
    this.watchInstallDir();

    // 10초 폴백 폴링 — fs.watch 누락 방어 + 설치 디렉토리 재탐색
    this.pollTimer = setInterval(() => {
      this.checkAndConnect();
      if (!this.fsWatcher) this.watchInstallDir();
    }, 10_000);
  }

  /** 락파일이 생성/삭제되는 롤 설치 디렉토리를 감시 */
  private watchInstallDir(): void {
    const dir = this.lockfileOverride
      ? path.dirname(this.lockfileOverride)
      : resolveLeagueInstallDir();
    if (!dir) return; // 롤 미설치 — 폴링만 사용

    try {
      this.fsWatcher = fs.watch(dir, (event) => {
        if (event === 'rename') this.checkAndConnect();
      });
    } catch {
      this.fsWatcher = null;
    }
  }

  stop(): void {
    this.stopped = true;
    this.fsWatcher?.close();
    this.fsWatcher = null;
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
    this.disconnectWs();
  }

  private checkAndConnect(): void {
    if (this.stopped) return;

    const lockfilePath = this.currentLockfilePath();

    if (lockfilePath) {
      // 이미 연결됐거나 연결 시도 중이면 재연결 불필요
      if (
        this.ws &&
        (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }
      try {
        this.connectWs(readCredentials(lockfilePath));
      } catch (err) {
        this.emit({ type: 'error', message: String(err) });
      }
    } else {
      if (this.ws) {
        this.disconnectWs();
        this.emit({ type: 'disconnected' });
      }
    }
  }

  private connectWs(credentials: LcuCredentials): void {
    this.disconnectWs();
    this.emit({ type: 'disconnected' }); // 연결 시도 전 상태 초기화

    this.ws = new WebSocket(`wss://127.0.0.1:${credentials.port}/`, {
      headers: { Authorization: authHeader(credentials.password) },
      rejectUnauthorized: false, // LCU 자체 서명 인증서
    });

    this.ws.on('open', () => {
      this.ws!.send(JSON.stringify([5, CHAMP_SELECT_EVENT]));
      this.ws!.send(JSON.stringify([5, GAMEFLOW_EVENT]));
      this.emit({ type: 'connected', credentials });
    });

    this.ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as unknown[];
        if (msg[0] === 8 && msg[1] === GAMEFLOW_EVENT) {
          const data = (msg[2] as { data?: unknown } | undefined)?.data;
          if (typeof data === 'string') this.emit({ type: 'gameflow', phase: data });
        }
        if (msg[0] === 8 && msg[1] === CHAMP_SELECT_EVENT) {
          const payload = msg[2] as { data?: unknown; eventType?: string };
          // 픽이 끝나면 Delete 와 함께 data 가 비어 온다. 그대로 넘기면 받는 쪽에서 throw 가
          // 나고 아래 catch 에 묻혀, 게임 중에도 마지막 픽 화면이 남는다.
          if (payload.eventType === 'Delete' || !payload.data) {
            this.emit({ type: 'champ-select-end' });
          } else {
            this.emit({ type: 'champ-select', session: payload.data });
          }
        }
      } catch (err) {
        // 한 메시지가 깨져도 연결은 유지한다 — 원인 추적용으로만 남긴다
        this.emit({ type: 'error', message: `LCU 메시지 해석 실패: ${String(err)}` });
      }
    });

    this.ws.on('close', () => {
      this.emit({ type: 'disconnected' });
      // 락파일이 아직 있으면 5초 후 재연결 시도
      setTimeout(() => this.checkAndConnect(), 5_000);
    });

    this.ws.on('error', (err) => {
      this.emit({ type: 'error', message: err.message });
    });
  }

  private disconnectWs(): void {
    if (this.ws) {
      this.ws.removeAllListeners();
      this.ws.terminate();
      this.ws = null;
    }
  }
}

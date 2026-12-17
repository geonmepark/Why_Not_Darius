export interface LcuCredentials {
  port: number;
  password: string;
  protocol: 'https' | 'http';
}

export type LcuStatus = 'disconnected' | 'connecting' | 'connected';

export type Position = 'TOP' | 'JUNGLE' | 'MIDDLE' | 'BOTTOM' | 'UTILITY';

/**
 * LCU 응답에서 각자 따로 검증하는 필드 묶음. 한 묶음이 롤 패치로 깨져도
 * 그 묶음이 쓰이는 표시만 꺼지고 나머지는 그대로 동작한다.
 */
export type DraftPart = 'theirTeam' | 'myTeam' | 'actions' | 'bans' | 'timer';

export interface DraftSlot {
  cellId: number;
  /** LCU 숫자 키("266"). 아직 고르지 않았으면 null */
  championId: string | null;
  /** 픽 확정 여부. 밴·픽 순서를 못 읽으면 championId 유무로 대신한다 */
  locked: boolean;
  position: Position | null;
  isMe: boolean;
}

/** 챔프 선택 세션을 렌더러가 쓰기 좋은 모양으로 정리한 것 — LCU 원본 형식은 main 밖으로 나가지 않는다 */
export interface DraftState {
  /** LCU timer.phase 그대로 (PLANNING / BAN_PICK / FINALIZATION ...). 못 읽으면 '' */
  phase: string;
  myPosition: Position | null;
  allies: DraftSlot[];
  enemies: DraftSlot[];
  bannedIds: string[];
  myAction: { type: 'ban' | 'pick'; inProgress: boolean; turnsUntil: number } | null;
  /** 읽지 못한 필드 묶음. 비어 있으면 정상 */
  degraded: DraftPart[];
}

// IPC 메시지 shape
export interface LcuStatusEvent {
  status: LcuStatus;
}

/** 렌더러가 마운트 시점에 현재 상태를 끌어오기 위한 스냅샷 */
export interface LcuSnapshot {
  status: LcuStatus;
  draft: DraftState | null;
}

// ElectronApi 는 LCU 외 채널도 담게 되어 electron/api-types.ts 로 옮겼다.

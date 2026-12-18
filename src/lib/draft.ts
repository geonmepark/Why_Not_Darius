import type { DraftState, Position } from '../../electron/lcu/types';

/** 챔피언 키는 LCU 숫자 키("266") 기준 */
export type Availability = 'ok' | 'banned' | 'allyPicked' | 'enemyPicked';

export const AVAILABILITY_LABEL: Record<Exclude<Availability, 'ok'>, string> = {
  banned: '밴됨',
  allyPicked: '아군 픽',
  enemyPicked: '상대 픽',
};

export function availability(key: string, draft: DraftState): Availability {
  if (draft.bannedIds.includes(key)) return 'banned';
  // 아군 호버는 아직 바뀔 수 있으니 확정된 픽만 막는다
  if (draft.allies.some((s) => !s.isMe && s.locked && s.championId === key)) return 'allyPicked';
  if (draft.enemies.some((s) => s.championId === key)) return 'enemyPicked';
  return 'ok';
}

export interface LaneOpponent {
  key: string;
  /** LCU 가 포지션을 주지 않아 챔피언 주 포지션으로 짐작했는지 */
  estimated: boolean;
}

/**
 * 상대 확정 픽을 맞라인 후보와 나머지로 나눈다.
 * LCU 가 상대 포지션을 주면 그대로 쓰고, 없을 때만(랭크 등) 챔피언 주 포지션으로 추정한다.
 * 내 포지션을 모르면(일반·칼바람) 맞라인 없이 전원이 나머지가 된다.
 */
export function splitOpponents(
  draft: DraftState,
  positionsByKey: Record<string, Position[]>,
): { lane: LaneOpponent[]; others: string[] } {
  // 단일 챔피언 모드처럼 같은 챔피언이 여럿이면 카드는 하나만
  const seen = new Set<string>();
  const picked = draft.enemies.filter(
    (s) => s.championId !== null && !seen.has(s.championId) && !!seen.add(s.championId),
  );
  const mine = draft.myPosition;
  const lane: LaneOpponent[] = !mine
    ? []
    : picked.some((s) => s.position === mine)
      ? picked
          .filter((s) => s.position === mine)
          .map((s) => ({ key: s.championId!, estimated: false }))
      : picked
          .filter((s) => s.position === null && positionsByKey[s.championId!]?.includes(mine))
          .map((s) => ({ key: s.championId!, estimated: true }));
  const laneKeys = new Set(lane.map((o) => o.key));
  return { lane, others: picked.map((s) => s.championId!).filter((k) => !laneKeys.has(k)) };
}

export interface CounterOption {
  key: string;
  /** 사용자가 정한 원래 순위 (1부터) */
  rank: number;
  status: Availability;
}

/** 고를 수 없는 카운터는 그대로 두되, 고를 수 있는 것 중 가장 높은 순위를 best 로 올린다 */
export function rankCounters(
  counterKeys: string[],
  draft: DraftState,
): { options: CounterOption[]; best: string | null } {
  const options = counterKeys.map((key, i) => ({
    key,
    rank: i + 1,
    status: availability(key, draft),
  }));
  return { options, best: options.find((o) => o.status === 'ok')?.key ?? null };
}

export type PhaseTone = 'ban' | 'pick' | 'idle';

const PHASE_LABEL: Record<string, string> = {
  PLANNING: '준비 단계',
  BAN_PICK: '밴·픽 진행 중',
  FINALIZATION: '픽 확정 · 게임 시작 대기',
  GAME_STARTING: '게임 시작 중',
};

export function phaseLabel(draft: DraftState): { text: string; tone: PhaseTone } {
  const action = draft.myAction;
  if (action) {
    const what = action.type === 'ban' ? '밴' : '픽';
    if (action.inProgress) return { text: `${what} 단계 · 내 차례`, tone: action.type };
    if (action.turnsUntil > 0)
      return { text: `내 ${what}까지 ${action.turnsUntil}턴`, tone: action.type };
    return { text: `곧 내 ${what} 차례`, tone: action.type };
  }
  return { text: PHASE_LABEL[draft.phase] ?? '챔피언 선택', tone: 'idle' };
}

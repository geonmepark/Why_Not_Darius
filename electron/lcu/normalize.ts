import { z } from 'zod';
import type { DraftPart, DraftSlot, DraftState, Position } from './types';

/**
 * LCU 는 Riot 이 공식 지원하지 않는 API 라 패치 때 예고 없이 바뀔 수 있다.
 * 그래서 세션을 한 덩어리로 검증하지 않고 필드 묶음마다 따로 검증한다.
 * 깨진 묶음은 degraded 에 이름을 남기고 빈 값으로 두며, 절대 throw 하지 않는다.
 * 필드명은 실측 전 기준이다 — scripts/lcu-canary.ts 로 실제 클라이언트와 대조한다.
 */

// 없어도 되는 필드(포지션)는 형식이 틀려도 그 값만 비운다 — 부가 정보 때문에 팀 전체(핵심)가 꺼지지 않게
const cell = z.object({
  cellId: z.number(),
  championId: z.number(),
  assignedPosition: z.string().optional().catch(undefined),
});

const schemas = {
  theirTeam: z.object({ theirTeam: z.array(cell) }),
  myTeam: z.object({ myTeam: z.array(cell), localPlayerCellId: z.number() }),
  actions: z.object({
    actions: z.array(
      z.array(
        z.object({
          actorCellId: z.number(),
          championId: z.number(),
          completed: z.boolean(),
          isInProgress: z.boolean(),
          type: z.string(),
        }),
      ),
    ),
  }),
  bans: z.object({
    bans: z.object({ myTeamBans: z.array(z.number()), theirTeamBans: z.array(z.number()) }),
  }),
  timer: z.object({ timer: z.object({ phase: z.string() }) }),
} satisfies Record<DraftPart, z.ZodType>;

type Parsed = { [K in DraftPart]: z.infer<(typeof schemas)[K]> | null };

const POSITIONS: readonly Position[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'];

/** LCU 는 소문자("middle")로 주고 CDragon 은 대문자("MIDDLE")를 쓴다 — 둘 다 받는다 */
function toPosition(raw: string | undefined): Position | null {
  const upper = raw?.toUpperCase() as Position | undefined;
  return upper && POSITIONS.includes(upper) ? upper : null;
}

const toKey = (id: number): string | null => (id > 0 ? String(id) : null);

export function normalizeDraft(raw: unknown): DraftState {
  const parsed = {} as Parsed;
  const degraded: DraftPart[] = [];
  for (const part of Object.keys(schemas) as DraftPart[]) {
    const result = schemas[part].safeParse(raw);
    (parsed as Record<DraftPart, unknown>)[part] = result.success ? result.data : null;
    if (!result.success) degraded.push(part);
  }

  const turns = parsed.actions?.actions ?? null;
  const lockedCells = new Set(
    (turns ?? [])
      .flat()
      .filter((a) => a.type === 'pick' && a.completed)
      .map((a) => a.actorCellId),
  );
  const toSlot = (c: z.infer<typeof cell>, myCellId: number | null): DraftSlot => ({
    cellId: c.cellId,
    championId: toKey(c.championId),
    // 순서를 못 읽으면 "골라져 있으면 확정"으로 본다 — 상대 픽은 원래 확정돼야 보인다
    locked: turns ? lockedCells.has(c.cellId) : c.championId > 0,
    position: toPosition(c.assignedPosition),
    isMe: c.cellId === myCellId,
  });

  const myCellId = parsed.myTeam?.localPlayerCellId ?? null;
  const allies = (parsed.myTeam?.myTeam ?? []).map((c) => toSlot(c, myCellId));
  const enemies = (parsed.theirTeam?.theirTeam ?? []).map((c) => toSlot(c, null));

  const banned = new Set<number>([
    ...(parsed.bans?.bans.myTeamBans ?? []),
    ...(parsed.bans?.bans.theirTeamBans ?? []),
    ...(turns ?? [])
      .flat()
      .filter((a) => a.type === 'ban' && a.completed)
      .map((a) => a.championId),
  ]);

  return {
    phase: parsed.timer?.timer.phase ?? '',
    myPosition: allies.find((s) => s.isMe)?.position ?? null,
    allies,
    enemies,
    bannedIds: [...banned].flatMap((id) => toKey(id) ?? []),
    myAction: turns && myCellId !== null ? findMyAction(turns, myCellId) : null,
    degraded,
  };
}

type Turn = NonNullable<Parsed['actions']>['actions'][number];

function findMyAction(turns: Turn[], myCellId: number): DraftState['myAction'] {
  const current = turns.findIndex((t) => t.some((a) => !a.completed));
  if (current < 0) return null;
  for (let i = current; i < turns.length; i++) {
    const mine = turns[i].find(
      (a) => a.actorCellId === myCellId && !a.completed && (a.type === 'ban' || a.type === 'pick'),
    );
    if (mine) {
      return {
        type: mine.type as 'ban' | 'pick',
        inProgress: mine.isInProgress,
        turnsUntil: i - current,
      };
    }
  }
  return null;
}

/**
 * 진단 파일에 남기기 전에 지울 키. 소환사 식별값과, 사람을 찾아낼 수 있는 경기 번호(gameId),
 * 챔프 선택 채팅방 접속 정보(chatDetails 의 jwt·password)까지 지운다.
 */
const IDENTIFYING =
  /summoner|puuid|name|tagline|playerid|accountid|obfuscated|gameid|chat|jwt|token|password/i;

export function redactIdentifiers(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactIdentifiers);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        IDENTIFYING.test(k) ? '[redacted]' : redactIdentifiers(v),
      ]),
    );
  }
  return value;
}

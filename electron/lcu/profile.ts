import { z } from 'zod';
import type { PlayerProfile, Position, ProfilePart, RecentGame } from './types';

/**
 * 숙련도·최근 전적·보유 챔피언 응답을 정리한다. normalizeDraft 와 같은 원칙:
 * 묶음마다 따로 검증하고, 목록 안의 항목 하나가 이상하면 그 항목만 버린다.
 * 응답이 아예 다른 모양이면 그 묶음을 degraded 로 표시한다. 절대 throw 하지 않는다.
 * 필드명은 실측 전 기준이다 — scripts/lcu-canary.ts 로 실제 클라이언트와 대조한다.
 */

/** 목록 항목을 하나씩 검증. 목록이 아니거나, 항목이 있는데 하나도 안 맞으면 형식이 바뀐 것 */
function parseList<T>(raw: unknown, item: z.ZodType<T>): T[] | null {
  if (!Array.isArray(raw)) return null;
  const ok = raw.flatMap((x) => {
    const r = item.safeParse(x);
    return r.success ? [r.data] : [];
  });
  return raw.length > 0 && ok.length === 0 ? null : ok;
}

const masteryItem = z.object({ championId: z.number(), championPoints: z.number() });

const gameItem = z.object({
  gameId: z.number(),
  gameCreation: z.number(),
  mapId: z.number().optional().catch(undefined),
  // 현재 소환사 전적 목록에서는 participants 에 나 한 명만 담긴다 (실측 확인 필요)
  participants: z
    .array(
      z.object({
        championId: z.number(),
        stats: z.object({ win: z.boolean() }),
        timeline: z
          .object({ lane: z.string().optional(), role: z.string().optional() })
          .optional()
          .catch(undefined),
      }),
    )
    .min(1),
});

const ownedItem = z.object({
  id: z.number(),
  freeToPlay: z.boolean().optional().catch(undefined),
  ownership: z
    .object({
      owned: z.boolean().optional(),
      rental: z.object({ rented: z.boolean().optional() }).optional(),
    })
    .optional()
    .catch(undefined),
});

const SUMMONERS_RIFT = 11;

/** 전적의 lane/role 은 자주 NONE 이다 — 확실할 때만 포지션으로 쓴다 */
function toPosition(lane?: string, role?: string): Position | null {
  const l = lane?.toUpperCase();
  const r = role?.toUpperCase() ?? '';
  if (l === 'TOP') return 'TOP';
  if (l === 'JUNGLE') return 'JUNGLE';
  if (l === 'MIDDLE' || l === 'MID') return 'MIDDLE';
  if (l === 'BOTTOM' || l === 'BOT') return r.includes('SUPPORT') ? 'UTILITY' : 'BOTTOM';
  return null;
}

export interface ProfileResponses {
  mastery?: unknown;
  /** /lol-match-history/v1/products/lol/current-summoner/matches 응답 전체 */
  history?: unknown;
  owned?: unknown;
}

export function normalizeProfile(res: ProfileResponses, now = Date.now()): PlayerProfile {
  const degraded: ProfilePart[] = [];

  const masteryList = parseList(res.mastery, masteryItem);
  if (!masteryList) degraded.push('mastery');
  const mastery = Object.fromEntries(
    (masteryList ?? []).map((m) => [String(m.championId), m.championPoints]),
  );

  const historyRoot = z
    .object({ games: z.object({ games: z.array(z.unknown()) }) })
    .safeParse(res.history);
  const gameList = historyRoot.success ? parseList(historyRoot.data.games.games, gameItem) : null;
  if (!gameList) degraded.push('history');
  const games: RecentGame[] = (gameList ?? [])
    .filter((g) => g.mapId === undefined || g.mapId === SUMMONERS_RIFT)
    .map((g) => {
      const me = g.participants[0];
      return {
        gameId: g.gameId,
        createdAt: g.gameCreation,
        championId: String(me.championId),
        win: me.stats.win,
        position: toPosition(me.timeline?.lane, me.timeline?.role),
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);

  const ownedList = parseList(res.owned, ownedItem);
  if (!ownedList) degraded.push('owned');
  const owned = ownedList
    ? ownedList
        .filter(
          (c) =>
            c.ownership?.owned !== false || c.freeToPlay === true || c.ownership?.rental?.rented,
        )
        .map((c) => String(c.id))
    : null;

  return { games, mastery, owned, fetchedAt: now, degraded };
}

/**
 * 응답 자체가 없던 묶음(HTTP 실패·시간 초과)은 롤 업데이트가 아니라 일시 오류다.
 * 게임 직후처럼 LCU 가 잠깐 바쁠 때 이미 읽어 둔 값을 빈 값으로 덮지 않도록 이전 값을 쓴다.
 * 응답은 왔는데 형식이 틀린 묶음은 그대로 degraded 로 둔다.
 */
export function carryOver(
  prev: PlayerProfile | null,
  next: PlayerProfile,
  unanswered: ProfilePart[],
): PlayerProfile {
  if (!prev) return next;
  const out: PlayerProfile = { ...next, degraded: [...next.degraded] };
  for (const part of unanswered) {
    if (prev.degraded.includes(part)) continue;
    if (part === 'mastery') out.mastery = prev.mastery;
    if (part === 'history') out.games = prev.games;
    if (part === 'owned') out.owned = prev.owned;
    out.degraded = out.degraded.filter((p) => p !== part);
  }
  return out;
}

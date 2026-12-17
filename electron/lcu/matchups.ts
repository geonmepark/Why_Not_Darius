import { z } from 'zod';
import type { MatchupRecord, MatchupsFile, PendingMatchup } from '../api-types';
import type { DraftState, RecentGame } from './types';

/** 오래된 기록부터 버린다 — 파일이 끝없이 커지지 않게 */
export const MAX_RECORDS = 500;
/** 챔프 선택 종료 뒤 이 시간 안에 시작된 같은 챔피언 경기만 그 판으로 본다 */
const MATCH_WINDOW_BEFORE_MS = 15 * 60_000;
const MATCH_WINDOW_AFTER_MS = 3 * 60 * 60_000;
/** 닷지 등으로 경기가 없으면 이 시간 뒤 대기 기록을 버린다 */
export const PENDING_TTL_MS = 6 * 60 * 60_000;

const position = z.enum(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']).nullable();
const key = z.string().regex(/^\d+$/);
const pendingSchema = z.object({
  at: z.number(),
  myChampion: key,
  myPosition: position,
  enemies: z.array(key),
  enemyPositions: z.array(position),
});
const recordSchema = pendingSchema.extend({ gameId: z.number(), win: z.boolean() });

export const emptyMatchups = (): MatchupsFile => ({ version: 1, pending: null, games: [] });

/** 어떤 값이 와도 throw 하지 않는다. 기록 하나가 깨지면 그 기록만 버린다 */
export function parseMatchups(raw: unknown): MatchupsFile {
  if (typeof raw !== 'object' || raw === null) return emptyMatchups();
  const r = raw as { pending?: unknown; games?: unknown };
  const pending = pendingSchema.safeParse(r.pending);
  const games = Array.isArray(r.games)
    ? r.games.flatMap((g) => {
        const p = recordSchema.safeParse(g);
        return p.success ? [p.data] : [];
      })
    : [];
  return {
    version: 1,
    pending: pending.success ? pending.data : null,
    games: games.slice(-MAX_RECORDS),
  };
}

/** 챔프 선택이 끝날 때. 내 픽이 확정되지 않았으면(확정 전 닷지 등) 남기지 않는다 */
export function capturePending(draft: DraftState | null, now: number): PendingMatchup | null {
  const me = draft?.allies.find((s) => s.isMe);
  if (!draft || !me?.locked || !me.championId) return null;
  const enemies = draft.enemies.filter((s) => s.championId);
  return {
    at: now,
    myChampion: me.championId,
    myPosition: draft.myPosition,
    enemies: enemies.map((s) => s.championId!),
    enemyPositions: enemies.map((s) => s.position),
  };
}

/**
 * 최근 전적에서 대기 기록의 경기를 찾아 승패를 붙인다. 바뀐 게 없으면 changed=false.
 * 같은 gameId 는 두 번 기록하지 않는다.
 */
export function resolvePending(
  file: MatchupsFile,
  games: RecentGame[],
  now: number,
): { file: MatchupsFile; changed: boolean } {
  const p = file.pending;
  if (!p) return { file, changed: false };
  const recorded = new Set(file.games.map((g) => g.gameId));
  const match = games
    .filter(
      (g) =>
        g.championId === p.myChampion &&
        g.createdAt >= p.at - MATCH_WINDOW_BEFORE_MS &&
        g.createdAt <= p.at + MATCH_WINDOW_AFTER_MS &&
        !recorded.has(g.gameId),
    )
    .sort((a, b) => a.createdAt - b.createdAt)[0];

  if (match) {
    const record: MatchupRecord = { ...p, gameId: match.gameId, win: match.win };
    return {
      file: { ...file, pending: null, games: [...file.games, record].slice(-MAX_RECORDS) },
      changed: true,
    };
  }
  if (now - p.at > PENDING_TTL_MS) return { file: { ...file, pending: null }, changed: true };
  return { file, changed: false };
}

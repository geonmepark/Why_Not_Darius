import type { PlayerProfile, PoolFile, Position, RecentGame } from '../../electron/api-types';

export interface PoolEntry {
  key: string;
  games: number;
  wins: number;
  mastery: number;
  pinned: boolean;
}

/** 3판 3승 같은 소표본이 과대평가되지 않게 5승 5패를 미리 깔아 둔 승률 */
export const adjustedWinRate = (wins: number, games: number) => (wins + 5) / (games + 10);

/**
 * 전적에 포지션이 없으면(lane NONE) 챔피언의 첫 번째 주 포지션으로 본다.
 * shortcut: CDragon 포지션 순서가 주 포지션 순이라는 보장은 없다 — 실측 전적 포지션이
 * 자주 비면 챔피언별 픽률 데이터로 바꾼다.
 */
export function positionOfGame(
  g: RecentGame,
  positionsByKey: Record<string, Position[]>,
): Position | null {
  return g.position ?? positionsByKey[g.championId]?.[0] ?? null;
}

/** 최근 전적에서 가장 많이 간 라인 */
export function mainPosition(
  profile: PlayerProfile | null,
  positionsByKey: Record<string, Position[]>,
): Position | null {
  const count = new Map<Position, number>();
  for (const g of profile?.games ?? []) {
    const pos = positionOfGame(g, positionsByKey);
    if (pos) count.set(pos, (count.get(pos) ?? 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * 한 라인의 내 챔프 폭. 고정한 챔피언이 순서대로 먼저, 그다음 그 라인 판수·숙련도 순.
 * 제외한 챔피언은 빠진다. 숙련도만 높은 챔피언은 그 라인에 맞는 것 중 상위 3개만 후보로 넣는다.
 */
export function computePool(
  position: Position,
  profile: PlayerProfile | null,
  pool: PoolFile,
  positionsByKey: Record<string, Position[]>,
  limit = 8,
): PoolEntry[] {
  const stats = new Map<string, { games: number; wins: number }>();
  for (const g of profile?.games ?? []) {
    if (positionOfGame(g, positionsByKey) !== position) continue;
    const s = stats.get(g.championId) ?? { games: 0, wins: 0 };
    stats.set(g.championId, { games: s.games + 1, wins: s.wins + (g.win ? 1 : 0) });
  }
  const mastery = profile?.mastery ?? {};
  const excluded = new Set(pool.excluded);
  const pinned = (pool.pinned[position] ?? []).filter((k) => !excluded.has(k));

  const masteryTop = Object.entries(mastery)
    .filter(([k]) => positionsByKey[k]?.includes(position) && !stats.has(k))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k]) => k);

  const others = [...new Set([...stats.keys(), ...masteryTop])]
    .filter((k) => !excluded.has(k) && !pinned.includes(k))
    .map((k) => ({ k, s: stats.get(k), m: mastery[k] ?? 0 }))
    .sort((a, b) => (b.s?.games ?? 0) - (a.s?.games ?? 0) || b.m - a.m)
    .map((x) => x.k);

  const entry = (key: string, isPinned: boolean): PoolEntry => ({
    key,
    games: stats.get(key)?.games ?? 0,
    wins: stats.get(key)?.wins ?? 0,
    mastery: mastery[key] ?? 0,
    pinned: isPinned,
  });
  return [
    ...pinned.map((k) => entry(k, true)),
    ...others.slice(0, Math.max(0, limit - pinned.length)).map((k) => entry(k, false)),
  ];
}

/** 고정과 제외는 서로 배타적이다 — 한쪽에 넣으면 다른 쪽에서 뺀다 */
export function togglePin(pool: PoolFile, position: Position, key: string): PoolFile {
  const list = pool.pinned[position] ?? [];
  const pinned = list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
  return {
    ...pool,
    pinned: { ...pool.pinned, [position]: pinned },
    excluded: pool.excluded.filter((k) => k !== key),
  };
}

export function toggleExclude(pool: PoolFile, key: string): PoolFile {
  if (pool.excluded.includes(key)) {
    return { ...pool, excluded: pool.excluded.filter((k) => k !== key) };
  }
  const pinned = Object.fromEntries(
    Object.entries(pool.pinned).map(([pos, keys]) => [pos, keys.filter((k) => k !== key)]),
  ) as PoolFile['pinned'];
  return { ...pool, pinned, excluded: [...pool.excluded, key] };
}

import type { DraftState, MatchupRecord, Position } from '../../electron/api-types';
import { availability } from './draft';

/**
 * 기록의 맞라인 상대. LCU 가 상대 포지션을 줬으면 그대로, 아니면 그 포지션이 주 포지션인
 * 상대가 딱 한 명일 때만 인정한다 — 애매하면 기록에서 빼는 게 틀린 통계보다 낫다.
 */
export function laneOpponentOf(
  r: MatchupRecord,
  positionsByKey: Record<string, Position[]>,
): string | null {
  if (!r.myPosition) return null;
  const exact = r.enemies.filter((_, i) => r.enemyPositions[i] === r.myPosition);
  if (exact.length === 1) return exact[0];
  const guess = r.enemies.filter(
    (k, i) => r.enemyPositions[i] === null && positionsByKey[k]?.includes(r.myPosition!),
  );
  return guess.length === 1 ? guess[0] : null;
}

export interface Record2 {
  wins: number;
  losses: number;
}

/** 이 상대(맞라인)와의 내 전적. myChampion 을 주면 그 챔피언으로 한 판만 */
export function recordVs(
  records: MatchupRecord[],
  opponent: string,
  positionsByKey: Record<string, Position[]>,
  myChampion?: string,
): Record2 {
  const games = records.filter(
    (r) =>
      laneOpponentOf(r, positionsByKey) === opponent &&
      (myChampion === undefined || r.myChampion === myChampion),
  );
  const wins = games.filter((r) => r.win).length;
  return { wins, losses: games.length - wins };
}

export interface BanSuggestion extends Record2 {
  key: string;
}

/** 주 라인에서 3판 이상 만났고 진 게 더 많은 상대, 많이 진 순. 이미 밴·픽된 상대는 뺀다 */
export function banSuggestions(
  records: MatchupRecord[],
  position: Position,
  positionsByKey: Record<string, Position[]>,
  draft: DraftState,
  minGames = 3,
): BanSuggestion[] {
  const stats = new Map<string, Record2>();
  for (const r of records) {
    if (r.myPosition !== position) continue;
    const opp = laneOpponentOf(r, positionsByKey);
    if (!opp) continue;
    const s = stats.get(opp) ?? { wins: 0, losses: 0 };
    stats.set(opp, r.win ? { ...s, wins: s.wins + 1 } : { ...s, losses: s.losses + 1 });
  }
  return [...stats.entries()]
    .filter(
      ([k, s]) =>
        s.wins + s.losses >= minGames && s.losses > s.wins && availability(k, draft) === 'ok',
    )
    .map(([key, s]) => ({ key, ...s }))
    .sort((a, b) => b.losses - b.wins - (a.losses - a.wins) || b.losses - a.losses)
    .slice(0, 3);
}

/** 이 상대에게 내가 이긴 챔피언 — 카운터 미등록일 때 후보로 보여준다 */
export function winningPicksAgainst(
  records: MatchupRecord[],
  opponent: string,
  positionsByKey: Record<string, Position[]>,
): { key: string; wins: number }[] {
  const wins = new Map<string, number>();
  for (const r of records) {
    if (r.win && laneOpponentOf(r, positionsByKey) === opponent) {
      wins.set(r.myChampion, (wins.get(r.myChampion) ?? 0) + 1);
    }
  }
  return [...wins.entries()]
    .map(([key, n]) => ({ key, wins: n }))
    .sort((a, b) => b.wins - a.wins)
    .slice(0, 3);
}

/** 맞라인에서 minGames 번 이상 만났는데 카운터가 없는 상대 수 */
export function frequentUnregistered(
  records: MatchupRecord[],
  positionsByKey: Record<string, Position[]>,
  hasCounter: (key: string) => boolean,
  minGames = 2,
): string[] {
  const seen = new Map<string, number>();
  for (const r of records) {
    const opp = laneOpponentOf(r, positionsByKey);
    if (opp) seen.set(opp, (seen.get(opp) ?? 0) + 1);
  }
  return [...seen.entries()].filter(([k, n]) => n >= minGames && !hasCounter(k)).map(([k]) => k);
}

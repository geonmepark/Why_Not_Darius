import type { DraftState, PlayerProfile, PoolFile, Position } from '../../electron/api-types';
import type { Champion, CounterMap } from '../types/champion';
import { availability } from './draft';
import { adjustedWinRate, computePool } from './pool';

/** 설계 리포트의 출발점 가중치 — 실제 판에서 조정한다 */
export const WEIGHTS = { skill: 0.55, safety: 0.2, comp: 0.25 } as const;

export interface TeamComp {
  /** 나를 뺀 아군 확정 픽 수 */
  lockedAllies: number;
  /** 확정 아군의 마법 비중 0–1. 확정 픽이 없으면 null */
  apShare: number | null;
  /** Tank·Fighter 태그를 가진 확정 아군 수 */
  frontline: number;
  warnings: string[];
}

export function teamComp(draft: DraftState, byKey: Record<string, Champion>): TeamComp {
  const allies = draft.allies
    .filter((s) => !s.isMe && s.locked && s.championId)
    .flatMap((s) => byKey[s.championId!] ?? []);
  const attack = allies.reduce((n, c) => n + c.info.attack, 0);
  const magic = allies.reduce((n, c) => n + c.info.magic, 0);
  const apShare = allies.length > 0 && attack + magic > 0 ? magic / (attack + magic) : null;
  const frontline = allies.filter(
    (c) => c.tags.includes('Tank') || c.tags.includes('Fighter'),
  ).length;
  const warnings: string[] = [];
  // 한 명만 보고 편중을 말하긴 이르다
  if (allies.length >= 2 && apShare !== null) {
    if (apShare < 0.25) warnings.push('AP 딜러 없음');
    if (apShare > 0.75) warnings.push('AD 딜러 없음');
    if (frontline === 0) warnings.push('앞라인 없음');
  }
  return { lockedAllies: allies.length, apShare, frontline, warnings };
}

export interface Candidate {
  key: string;
  score: number;
  parts: { skill: number; safety: number; comp: number };
  reasons: string[];
}

export interface RecommendInput {
  draft: DraftState;
  position: Position;
  profile: PlayerProfile | null;
  pool: PoolFile;
  /** 상대 DDragon id → 내 카운터 DDragon id 목록 (counters.json 그대로) */
  counters: CounterMap;
  byKey: Record<string, Champion>;
  positionsByKey: Record<string, Position[]>;
  limit?: number;
}

/**
 * 맞라인을 모를 때의 선픽 추천. 후보는 내 챔프 폭(고정·그 라인 전적·숙련도)에서만 —
 * 못 다루는 챔피언 추천은 소음이다. 밴·픽됨·미보유·제외는 점수 전에 뺀다.
 */
export function recommendBlindPicks(input: RecommendInput): Candidate[] {
  const { draft, position, profile, pool, counters, byKey, positionsByKey, limit = 3 } = input;
  const owned = profile?.owned ? new Set(profile.owned) : null;
  const entries = computePool(position, profile, pool, positionsByKey, 12).filter(
    (e) => byKey[e.key] && availability(e.key, draft) === 'ok' && (!owned || owned.has(e.key)),
  );
  if (entries.length === 0) return [];

  const maxMastery = Math.max(1, ...entries.map((e) => e.mastery));
  const coverage = new Map(
    entries.map((e) => {
      const id = byKey[e.key].id;
      return [e.key, Object.values(counters).filter((list) => list.includes(id)).length];
    }),
  );
  const maxCoverage = Math.max(0, ...coverage.values());
  const comp = teamComp(draft, byKey);

  return entries
    .map((e): Candidate => {
      const c = byKey[e.key];
      const rate = e.games > 0 ? Math.round((e.wins / e.games) * 100) : null;
      const skill = e.pinned
        ? 1
        : 0.5 * Math.min(e.games / 10, 1) +
          0.3 * adjustedWinRate(e.wins, e.games) +
          0.2 * (e.mastery / maxMastery);

      const n = coverage.get(e.key) ?? 0;
      const safety = maxCoverage > 0 ? n / maxCoverage : 0;

      let compScore = 0.5;
      let compReason: string | null = null;
      if (comp.apShare !== null && comp.lockedAllies >= 2) {
        if (comp.apShare < 0.25 && c.info.magic >= 7) {
          compScore += 0.5;
          compReason = '아군 AP 없음';
        } else if (comp.apShare > 0.75 && c.info.attack >= 7) {
          compScore += 0.5;
          compReason = '아군 AD 없음';
        }
        if (comp.frontline === 0 && c.tags.includes('Tank')) {
          compScore += 0.3;
          compReason ??= '앞라인 보강';
        }
      }
      compScore = Math.min(1, compScore);

      const skillReason = e.pinned
        ? rate !== null
          ? `고정 · ${e.games}판 ${rate}%`
          : '고정 챔프'
        : rate !== null
          ? `최근 ${e.games}판 · ${rate}%`
          : '숙련도 높음';
      const reasons = [skillReason, compReason, n > 0 ? `카운터로 ${n}명 등록` : null]
        .filter((r): r is string => r !== null)
        .slice(0, 2);

      return {
        key: e.key,
        score: WEIGHTS.skill * skill + WEIGHTS.safety * safety + WEIGHTS.comp * compScore,
        parts: { skill, safety, comp: compScore },
        reasons,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

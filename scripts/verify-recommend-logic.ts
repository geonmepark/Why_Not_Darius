/*
 * 선픽 추천·아군 조합 판단을 실제로 실행해 확인한다.
 *   npx tsx scripts/verify-recommend-logic.ts
 */
import { normalizeDraft } from '../electron/lcu/normalize';
import { normalizeProfile } from '../electron/lcu/profile';
import { parsePool } from '../electron/storage/pool';
import { recommendBlindPicks, teamComp, type RecommendInput } from '../src/lib/recommend';
import type { Champion } from '../src/types/champion';
import type { Position } from '../electron/lcu/types';

let fail = 0;
const check = (label: string, ok: boolean, extra = '') => {
  console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) fail++;
};

const champ = (
  key: string,
  id: string,
  attack: number,
  magic: number,
  tags: string[],
  positions: Position[],
): Champion => ({
  key,
  id,
  name: id,
  tags,
  imageUrl: '',
  positions,
  info: { attack, magic },
});
const list = [
  champ('103', 'Ahri', 3, 8, ['Mage', 'Assassin'], ['MIDDLE']),
  champ('61', 'Orianna', 4, 9, ['Mage'], ['MIDDLE']),
  champ('3', 'Galio', 1, 6, ['Tank', 'Mage'], ['MIDDLE']),
  champ('134', 'Syndra', 2, 9, ['Mage'], ['MIDDLE']),
  champ('238', 'Zed', 9, 1, ['Assassin'], ['MIDDLE']),
  champ('7', 'Leblanc', 1, 10, ['Assassin'], ['MIDDLE']),
  champ('122', 'Darius', 9, 0, ['Fighter', 'Tank'], ['TOP']),
  champ('59', 'JarvanIV', 6, 3, ['Tank', 'Fighter'], ['JUNGLE']),
  champ('51', 'Caitlyn', 8, 2, ['Marksman'], ['BOTTOM']),
  champ('157', 'Yasuo', 8, 4, ['Fighter', 'Assassin'], ['MIDDLE']),
];
const byKey = Object.fromEntries(list.map((c) => [c.key, c]));
const positionsByKey = Object.fromEntries(list.map((c) => [c.key, c.positions]));

const games: object[] = [];
let id = 1;
const add = (c: number, n: number, w: number) => {
  for (let i = 0; i < n; i++) {
    games.push({
      gameId: id++,
      gameCreation: 1000 + id,
      mapId: 11,
      participants: [
        { championId: c, stats: { win: i < w }, timeline: { lane: 'MIDDLE', role: 'SOLO' } },
      ],
    });
  }
};
add(103, 7, 4); // 아리 7판 4승
add(61, 5, 3); // 오리아나 5판 3승
add(7, 1, 1); // 르블랑 1판 1승 — 소표본
add(238, 4, 2); // 제드 4판 2승
const profile = normalizeProfile({
  history: { games: { games } },
  mastery: [
    { championId: 103, championPoints: 150000 },
    { championId: 3, championPoints: 90000 },
  ],
  owned: [103, 61, 3, 7, 238, 157].map((x) => ({ id: x, ownership: { owned: true } })),
});

const session = (allyPicks: number[], enemyPicks: number[], bans: number[] = []) => ({
  localPlayerCellId: 2,
  myTeam: [0, 1, 2, 3, 4].map((cellId) => ({
    cellId,
    championId: cellId === 2 ? 0 : (allyPicks[cellId > 2 ? cellId - 1 : cellId] ?? 0),
    assignedPosition: ['top', 'jungle', 'middle', 'bottom', 'utility'][cellId],
  })),
  theirTeam: [5, 6, 7, 8, 9].map((cellId, i) => ({
    cellId,
    championId: enemyPicks[i] ?? 0,
    assignedPosition: '',
  })),
  actions: [
    [
      ...[0, 1, 3, 4].map((c, i) => ({
        actorCellId: c,
        championId: allyPicks[i] ?? 0,
        completed: !!allyPicks[i],
        isInProgress: false,
        type: 'pick',
      })),
    ],
    [{ actorCellId: 2, championId: 0, completed: false, isInProgress: false, type: 'pick' }],
  ],
  bans: { myTeamBans: bans, theirTeamBans: [] },
  timer: { phase: 'BAN_PICK' },
});

const base = (draftRaw: object, over: Partial<RecommendInput> = {}): RecommendInput => ({
  draft: normalizeDraft(draftRaw),
  position: 'MIDDLE',
  profile,
  pool: parsePool({}),
  counters: {},
  byKey,
  positionsByKey,
  ...over,
});
const keys = (input: RecommendInput) => recommendBlindPicks(input).map((c) => c.key);

console.log('아군 조합');
const adHeavy = normalizeDraft(session([122, 59, 51], []));
const tc = teamComp(adHeavy, byKey);
check(
  '확정 3명, AP 비중 낮음',
  tc.lockedAllies === 3 && (tc.apShare ?? 1) < 0.25,
  String(tc.apShare),
);
check(
  '경고 = AP 딜러 없음 (앞라인은 2명이라 경고 없음)',
  JSON.stringify(tc.warnings) === '["AP 딜러 없음"]',
);
check(
  '확정 1명이면 경고 안 함',
  teamComp(normalizeDraft(session([51], [])), byKey).warnings.length === 0,
);
check('확정 0명이면 비중 없음', teamComp(normalizeDraft(session([], [])), byKey).apShare === null);

console.log('선픽 추천');
const recs = recommendBlindPicks(base(session([122, 59, 51], [])));
check('3개', recs.length === 3, recs.map((r) => r.key).join(','));
check(
  '1순위 = 아리 (판수·숙련도·AP)',
  recs[0].key === '103',
  recs.map((r) => `${r.key}:${r.score.toFixed(2)}`).join(' '),
);
check(
  '이유 최대 2개, 판수와 조합',
  JSON.stringify(recs[0].reasons) === '["최근 7판 · 57%","아군 AP 없음"]',
  JSON.stringify(recs[0].reasons),
);
check(
  'AD 챔프(제드)는 조합 가점 없음',
  (recommendBlindPicks(base(session([122, 59, 51], []), { limit: 10 })).find((r) => r.key === '238')
    ?.parts.comp ?? 0) === 0.5,
);
check(
  '소표본 보정: 르블랑 1판 1승 < 아리 7판 4승 (숙련)',
  (() => {
    const all = recommendBlindPicks(base(session([], []), { limit: 10 }));
    return (
      (all.find((r) => r.key === '7')?.parts.skill ?? 1) <
      (all.find((r) => r.key === '103')?.parts.skill ?? 0)
    );
  })(),
);
check('밴된 챔프 제외', !keys(base(session([], [], [103]))).includes('103'));
check('상대가 픽한 챔프 제외', !keys(base(session([], [103]), { limit: 10 })).includes('103'));
check(
  '미보유 제외 (오리아나만 보유 목록에서 뺌)',
  (() => {
    const p = { ...profile, owned: (profile.owned ?? []).filter((k) => k !== '61') };
    return !keys(base(session([], []), { profile: p, limit: 10 })).includes('61');
  })(),
);
check(
  '보유 목록을 못 읽었으면 미보유 판정 안 함',
  keys(base(session([], []), { profile: { ...profile, owned: null }, limit: 10 })).includes('61'),
);
check(
  '고정 챔프 우선 (갈리오 0판이어도)',
  keys(base(session([], []), { pool: parsePool({ pinned: { MIDDLE: ['3'] } }) }))[0] === '3',
);
check(
  '제외한 챔프는 안 나옴',
  !keys(base(session([], []), { pool: parsePool({ excluded: ['103'] }), limit: 10 })).includes(
    '103',
  ),
);
const safe = recommendBlindPicks(
  base(session([], []), {
    counters: { Zed: ['Galio'], Yasuo: ['Galio'], Leblanc: ['Galio', 'Ahri'] },
    limit: 10,
  }),
);
const galio = safe.find((r) => r.key === '3');
check(
  '카운터 등록 수 → 안정성 1.0 + 이유',
  galio?.parts.safety === 1 && (galio?.reasons.includes('카운터로 3명 등록') ?? false),
  JSON.stringify(galio),
);
check(
  '전적·고정 없으면 빈 추천',
  recommendBlindPicks(base(session([], []), { profile: null })).length === 0,
);
check(
  '점수는 0–1',
  recs.every((r) => r.score >= 0 && r.score <= 1),
);

console.log(fail === 0 ? '\n전체 통과' : `\n${fail}건 실패`);
process.exit(fail ? 1 : 0);

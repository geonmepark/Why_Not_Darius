/*
 * 매치업 기록(대기 → 승패 확정)과 밴 추천·전적 계산을 실제로 실행해 확인한다.
 *   npx tsx scripts/verify-matchups-logic.ts
 */
import { normalizeDraft } from '../electron/lcu/normalize';
import {
  capturePending,
  emptyMatchups,
  MAX_RECORDS,
  parseMatchups,
  PENDING_TTL_MS,
  resolvePending,
} from '../electron/lcu/matchups';
import {
  banSuggestions,
  frequentUnregistered,
  laneOpponentOf,
  recordVs,
  winningPicksAgainst,
} from '../src/lib/matchups';
import type { MatchupRecord, Position, RecentGame } from '../electron/api-types';

let fail = 0;
const check = (label: string, ok: boolean, extra = '') => {
  console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) fail++;
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const session = (meLocked: boolean) => ({
  localPlayerCellId: 2,
  myTeam: [
    { cellId: 0, championId: 122, assignedPosition: 'top' },
    { cellId: 2, championId: 127, assignedPosition: 'middle' },
  ],
  theirTeam: [
    { cellId: 5, championId: 266, assignedPosition: '' },
    { cellId: 7, championId: 238, assignedPosition: '' },
    { cellId: 8, championId: 0, assignedPosition: '' },
  ],
  actions: [
    [{ actorCellId: 0, championId: 122, completed: true, isInProgress: false, type: 'pick' }],
    [
      {
        actorCellId: 2,
        championId: 127,
        completed: meLocked,
        isInProgress: !meLocked,
        type: 'pick',
      },
    ],
  ],
  bans: { myTeamBans: [], theirTeamBans: [] },
  timer: { phase: 'FINALIZATION' },
});
const T0 = 1_765_000_000_000;

console.log('대기 기록');
const pending = capturePending(normalizeDraft(session(true)), T0);
check(
  '내 픽 확정 → 대기 기록',
  same(pending, {
    at: T0,
    myChampion: '127',
    myPosition: 'MIDDLE',
    enemies: ['266', '238'],
    enemyPositions: [null, null],
  }),
  JSON.stringify(pending),
);
check(
  '확정 전 끝남(닷지) → 남기지 않음',
  capturePending(normalizeDraft(session(false)), T0) === null,
);
check('draft 없음 → 남기지 않음', capturePending(null, T0) === null);

console.log('승패 확정');
const file = { ...emptyMatchups(), pending: pending! };
const g = (gameId: number, championId: string, createdAt: number, win: boolean): RecentGame => ({
  gameId,
  championId,
  createdAt,
  win,
  position: null,
});
const r1 = resolvePending(
  file,
  [g(1, '103', T0 + 60_000, true), g(2, '127', T0 + 90_000, false)],
  T0 + 3_600_000,
);
check(
  '같은 챔피언 경기를 찾아 확정',
  r1.changed &&
    r1.file.pending === null &&
    r1.file.games[0]?.gameId === 2 &&
    r1.file.games[0].win === false,
);
check(
  '다시 돌려도 중복 기록 없음',
  resolvePending(
    { ...r1.file, pending: pending! },
    [g(2, '127', T0 + 90_000, false)],
    T0 + 3_600_000,
  ).file.games.length === 1,
);
const notYet = resolvePending(file, [g(9, '127', T0 - 3_600_000, true)], T0 + 60_000);
check('이전 판(시간대 밖)은 무시하고 계속 대기', !notYet.changed && notYet.file.pending !== null);
const expired = resolvePending(file, [], T0 + PENDING_TTL_MS + 1);
check(
  '닷지 등으로 경기 없음 → 6시간 뒤 버림',
  expired.changed && expired.file.pending === null && expired.file.games.length === 0,
);

console.log('파일');
check(
  '깨진 값 → 빈 기록',
  same(parseMatchups('x'), emptyMatchups()) && same(parseMatchups(null), emptyMatchups()),
);
const mixed = parseMatchups({
  pending: { at: 'x' },
  games: [{ ...r1.file.games[0] }, { gameId: 'bad' }, null],
});
check(
  '깨진 기록 하나만 버리고 나머지 유지, 깨진 대기 기록은 null',
  mixed.games.length === 1 && mixed.pending === null,
);
const many = Array.from({ length: MAX_RECORDS + 20 }, (_, i) => ({
  ...r1.file.games[0],
  gameId: i,
}));
check(
  `최대 ${MAX_RECORDS}개, 오래된 것부터 버림`,
  (() => {
    const p = parseMatchups({ games: many });
    return p.games.length === MAX_RECORDS && p.games[0].gameId === 20;
  })(),
);

console.log('밴 추천·전적');
const positions: Record<string, Position[]> = {
  '238': ['MIDDLE'],
  '266': ['TOP'],
  '157': ['MIDDLE', 'TOP'],
  '112': ['MIDDLE'],
  '127': ['MIDDLE'],
  '103': ['MIDDLE'],
};
const rec = (
  gameId: number,
  myChampion: string,
  opp: string,
  win: boolean,
  extraEnemy = '266',
): MatchupRecord => ({
  gameId,
  at: T0 + gameId,
  myChampion,
  myPosition: 'MIDDLE',
  enemies: [extraEnemy, opp],
  enemyPositions: [null, null],
  win,
});
const records = [
  rec(1, '127', '238', true),
  rec(2, '127', '238', true),
  rec(3, '103', '238', false),
  rec(4, '103', '238', true),
  rec(5, '103', '112', false),
  rec(6, '103', '112', false),
  rec(7, '127', '112', true),
  rec(8, '103', '112', false),
  rec(9, '103', '157', false, '122'),
  rec(10, '103', '157', false, '122'),
];
check('맞라인 추정 (주 포지션 후보가 한 명)', laneOpponentOf(records[0], positions) === '238');
check(
  '후보가 둘이면 기록에서 뺌 (야스오 미드·탑 + 아트록스 탑 아님)',
  laneOpponentOf(rec(11, '103', '157', false, '238'), positions) === null,
);
check(
  'LCU 포지션이 있으면 그대로',
  laneOpponentOf({ ...records[0], enemyPositions: ['MIDDLE', null] }, positions) === '266',
);
check('제드 상대 전적 3승 1패', same(recordVs(records, '238', positions), { wins: 3, losses: 1 }));
check(
  '  리산드라로는 2승 0패',
  same(recordVs(records, '238', positions, '127'), { wins: 2, losses: 0 }),
);
const emptyDraft = normalizeDraft({
  ...session(false),
  theirTeam: [],
  bans: { myTeamBans: [], theirTeamBans: [] },
});
const bans = banSuggestions(records, 'MIDDLE', positions, emptyDraft);
check(
  '밴 추천 = 빅토르(1승 3패)만 — 제드는 이겼고, 야스오는 2판이라 제외',
  same(
    bans.map((b) => b.key),
    ['112'],
  ),
  JSON.stringify(bans),
);
const bannedDraft = normalizeDraft({
  ...session(false),
  bans: { myTeamBans: [112], theirTeamBans: [] },
});
check(
  '이미 밴된 상대는 추천 안 함',
  banSuggestions(records, 'MIDDLE', positions, bannedDraft).length === 0,
);
check('다른 라인 기록은 안 셈', banSuggestions(records, 'TOP', positions, emptyDraft).length === 0);
check(
  '제드 상대로 이긴 챔피언 = 리산드라 2승, 아리 1승',
  same(winningPicksAgainst(records, '238', positions), [
    { key: '127', wins: 2 },
    { key: '103', wins: 1 },
  ]),
);
check(
  '자주 만났는데 카운터 없는 상대 (2판 이상: 빅토르 4판, 야스오 2판)',
  same(
    frequentUnregistered(records, positions, (k) => k === '238'),
    ['112', '157'],
  ),
);

console.log(fail === 0 ? '\n전체 통과' : `\n${fail}건 실패`);
process.exit(fail ? 1 : 0);

/*
 * 계정 데이터 정규화·내 챔프 폭 파일·손상 파일 보존을 실제로 실행해 확인한다.
 *   npx tsx scripts/verify-profile-logic.ts
 * 응답 필드명은 실측 전 기준이다 — lcu-canary 덤프가 생기면 그 응답도 여기 넣는다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { carryOver, normalizeProfile } from '../electron/lcu/profile';
import { parsePool } from '../electron/storage/pool';
import { readJsonFile, writeJsonFile } from '../electron/storage/json-file';
import { computePool, mainPosition, toggleExclude, togglePin } from '../src/lib/pool';
import type { Position } from '../electron/lcu/types';

let fail = 0;
const check = (label: string, ok: boolean, extra = '') => {
  console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) fail++;
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const game = (
  gameId: number,
  at: number,
  championId: number,
  win: boolean,
  lane: string,
  role: string,
  mapId = 11,
) => ({
  gameId,
  gameCreation: at,
  mapId,
  queueId: 420,
  participants: [{ championId, stats: { win, kills: 3 }, timeline: { lane, role } }],
  participantIdentities: [{ player: { summonerName: 'me', puuid: 'x' } }],
});
const history = {
  accountId: 1,
  games: {
    gameCount: 5,
    games: [
      game(1, 1000, 103, true, 'MIDDLE', 'SOLO'),
      game(2, 3000, 103, false, 'MID', 'SOLO'),
      game(3, 2000, 412, true, 'BOTTOM', 'DUO_SUPPORT'),
      game(4, 4000, 22, false, 'NONE', 'NONE'),
      game(5, 5000, 103, true, 'MIDDLE', 'SOLO', 12), // 칼바람 — 제외
    ],
  },
};
const mastery = [
  { championId: 103, championPoints: 120000, championLevel: 7 },
  { championId: 61, championPoints: 80000, championLevel: 6 },
];
const owned = [
  { id: 103, ownership: { owned: true } },
  { id: 61, ownership: { owned: true } },
  { id: 22, ownership: { owned: false }, freeToPlay: true },
  { id: 999, ownership: { owned: false } },
];

console.log('정상 응답');
const p = normalizeProfile({ mastery, history, owned }, 42);
check('깨진 묶음 없음', p.degraded.length === 0, p.degraded.join(','));
check(
  '협곡만, 최신순',
  same(
    p.games.map((g) => g.gameId),
    [4, 2, 3, 1],
  ),
);
check(
  '포지션: MID→MIDDLE, 바텀+서포터→UTILITY, NONE→없음',
  same(
    p.games.map((g) => g.position),
    [null, 'MIDDLE', 'UTILITY', 'MIDDLE'],
  ),
);
check('승패·챔피언 키', p.games[1].win === false && p.games[1].championId === '103');
check('숙련도', same(p.mastery, { '103': 120000, '61': 80000 }));
check('보유: 미보유 제외, 무료는 포함', same(p.owned, ['103', '61', '22']));

console.log('LCU 형식이 바뀐 경우');
const oneBad = normalizeProfile({
  mastery,
  owned,
  history: { games: { games: [...history.games.games, { gameId: 'x' }] } },
});
check(
  '이상한 경기 하나는 버리고 나머지 유지',
  oneBad.degraded.length === 0 && oneBad.games.length === 4,
);
const allBad = normalizeProfile({
  mastery,
  owned,
  history: { games: { games: [{ id: 1 }, { id: 2 }] } },
});
check(
  '경기가 전부 안 맞으면 history 만 꺼짐',
  same(allBad.degraded, ['history']) && allBad.games.length === 0,
);
const moved = normalizeProfile({ mastery, owned, history: { games: history.games.games } });
check('전적 구조가 바뀌면 history 만 꺼짐', same(moved.degraded, ['history']));
check('  숙련도·보유는 유지', Object.keys(moved.mastery).length === 2 && moved.owned?.length === 3);
const empty = normalizeProfile({ mastery: [], history: { games: { games: [] } }, owned: [] });
check('빈 목록은 정상 (새 계정)', empty.degraded.length === 0 && same(empty.owned, []));
for (const junk of [undefined, null, 'oops', 42]) {
  let ok = false;
  try {
    const r = normalizeProfile({ mastery: junk, history: junk, owned: junk });
    ok = r.degraded.length === 3 && r.owned === null && r.games.length === 0;
  } catch {
    ok = false;
  }
  check(
    `응답 ${JSON.stringify(junk) ?? 'undefined'} → throw 없이 전부 꺼짐, 미보유 판정 안 함`,
    ok,
  );
}

console.log('일시 오류와 형식 변경 구분');
const good = normalizeProfile({ mastery, history, owned });
const blip = normalizeProfile({ mastery, history: undefined, owned });
const carried = carryOver(good, blip, ['history']);
check(
  '응답 없던 전적은 이전 값 유지, 이상 표시 안 함',
  carried.games.length === 4 && carried.degraded.length === 0,
);
const changed = normalizeProfile({ mastery, history: { games: history.games.games }, owned });
check(
  '응답은 왔는데 형식이 틀리면 그대로 이상 표시',
  carryOver(good, changed, []).degraded.includes('history'),
);
check('이전 값이 없으면 그대로', carryOver(null, blip, ['history']).degraded.includes('history'));
check('이전에도 못 읽었으면 유지하지 않음', carryOver(blip, blip, ['history']).games.length === 0);

console.log('내 챔프 폭 파일');
check('깨진 값 → 빈 기본값', same(parsePool([1, 2]), { version: 1, pinned: {}, excluded: [] }));
check(
  '모르는 포지션·숫자 아닌 키·중복 버림',
  same(
    parsePool({
      pinned: { MIDDLE: ['103', '103', 'Ahri', 7], SUPPORT: ['1'], TOP: [] },
      excluded: ['22', '22', null],
    }),
    { version: 1, pinned: { MIDDLE: ['103'] }, excluded: ['22'] },
  ),
);
check(
  '한 항목이 깨져도 나머지 유지',
  same(parsePool({ pinned: 'x', excluded: ['5'] }).excluded, ['5']),
);

console.log('내 챔프 폭 계산');
const positions: Record<string, Position[]> = {
  '103': ['MIDDLE'],
  '61': ['MIDDLE'],
  '22': ['BOTTOM'],
  '412': ['UTILITY'],
  '1': ['MIDDLE'],
  '7': ['MIDDLE'],
  '8': ['MIDDLE'],
};
const prof = normalizeProfile({ mastery, history, owned });
check(
  '주 라인 = 미드 (포지션 없는 경기는 챔피언 주 포지션)',
  mainPosition(prof, positions) === 'MIDDLE',
);
const mid = computePool('MIDDLE', prof, parsePool({}), positions);
check(
  '미드 판수 집계',
  mid[0].key === '103' && mid[0].games === 2 && mid[0].wins === 1,
  JSON.stringify(mid[0]),
);
check(
  '숙련도만 있는 챔피언도 후보',
  mid.some((e) => e.key === '61' && e.games === 0),
);
const pinnedPool = parsePool({ pinned: { MIDDLE: ['1'] }, excluded: ['103'] });
const mid2 = computePool('MIDDLE', prof, pinnedPool, positions);
check('고정이 맨 앞', mid2[0].key === '1' && mid2[0].pinned);
check('제외는 빠짐', !mid2.some((e) => e.key === '103'));
check(
  '개수 제한(고정은 항상 포함)',
  computePool('MIDDLE', prof, pinnedPool, positions, 1).length === 1,
);
check(
  '전적 없음 → 고정만',
  same(
    computePool('MIDDLE', null, pinnedPool, positions).map((e) => e.key),
    ['1'],
  ),
);
const p1 = togglePin(pinnedPool, 'MIDDLE', '103');
check(
  '고정하면 제외에서 빠짐',
  p1.pinned.MIDDLE?.includes('103') === true && !p1.excluded.includes('103'),
);
const p2 = toggleExclude(p1, '1');
check(
  '제외하면 모든 라인 고정에서 빠짐',
  !p2.pinned.MIDDLE?.includes('1') && p2.excluded.includes('1'),
);
check('다시 누르면 되돌림', !toggleExclude(p2, '1').excluded.includes('1'));

console.log('손상 파일 보존');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wnd-verify-'));
const file = path.join(dir, 'pool.json');
fs.writeFileSync(file, '{ "pinned": { "MIDDLE": ["103"] ', 'utf-8');
check('깨진 JSON → undefined', readJsonFile(file) === undefined);
const kept = fs.readdirSync(dir).filter((f) => f.startsWith('pool.corrupt-'));
check('원본은 .corrupt 사본으로 보존', kept.length === 1 && !fs.existsSync(file));
writeJsonFile(file, { ok: 1 });
check(
  '원자적 쓰기 후 다시 읽힘',
  same(readJsonFile(file), { ok: 1 }) && !fs.existsSync(`${file}.tmp`),
);
check('없는 파일 → undefined', readJsonFile(path.join(dir, 'none.json')) === undefined);
fs.rmSync(dir, { recursive: true, force: true });

console.log(fail === 0 ? '\n전체 통과' : `\n${fail}건 실패`);
process.exit(fail ? 1 : 0);

/*
 * 챔프 선택 정규화와 판단 로직을 실제로 실행해 확인한다. LCU 가 바뀐 상황(필드 이름·타입 변경,
 * 엉뚱한 응답)을 일부러 만들어, 앱이 죽지 않고 깨진 부분만 꺼지는지 본다.
 *   npx tsx scripts/verify-draft-logic.ts
 * 필드명은 실측 전 기준이다 — lcu-canary 덤프가 생기면 그 세션도 여기 넣는다.
 */
import { normalizeDraft, redactIdentifiers } from '../electron/lcu/normalize';
import { parseSettings } from '../electron/storage/settings';
import { availability, phaseLabel, rankCounters, splitOpponents } from '../src/lib/draft';

let fail = 0;
const check = (label: string, ok: boolean, extra = '') => {
  console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) fail++;
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const act = (
  actorCellId: number,
  type: string,
  championId: number,
  completed: boolean,
  isInProgress = false,
) => ({
  id: actorCellId * 10 + (type === 'ban' ? 1 : 2),
  actorCellId,
  championId,
  completed,
  isInProgress,
  isAllyAction: actorCellId < 5,
  type,
});

// 랭크 상황: 상대 포지션 비공개, 상대 미드(제드) 확정, 내 픽은 다음 턴
const ranked = {
  localPlayerCellId: 2,
  myTeam: [
    { cellId: 0, championId: 122, assignedPosition: 'top', summonerId: 111, gameName: 'me-ally' },
    { cellId: 1, championId: 59, assignedPosition: 'jungle' },
    { cellId: 2, championId: 0, assignedPosition: 'middle', puuid: 'secret' },
    { cellId: 3, championId: 51, assignedPosition: 'bottom' },
    { cellId: 4, championId: 0, assignedPosition: 'utility' },
  ],
  theirTeam: [
    { cellId: 5, championId: 266, assignedPosition: '' },
    { cellId: 6, championId: 64, assignedPosition: '' },
    { cellId: 7, championId: 238, assignedPosition: '' },
    { cellId: 8, championId: 0, assignedPosition: '' },
    { cellId: 9, championId: 0, assignedPosition: '' },
  ],
  actions: [
    [act(2, 'ban', 157, true), act(7, 'ban', 90, true)],
    [act(0, 'pick', 122, true)],
    [act(5, 'pick', 266, true), act(6, 'pick', 64, true)],
    [act(1, 'pick', 59, true), act(3, 'pick', 51, true)],
    [act(7, 'pick', 238, true), act(8, 'pick', 0, false, true)],
    [act(2, 'pick', 0, false), act(4, 'pick', 0, false)],
    [act(9, 'pick', 0, false)],
  ],
  bans: { myTeamBans: [157], theirTeamBans: [90], numBans: 2 },
  timer: { phase: 'BAN_PICK', adjustedTimeLeftInPhase: 27000 },
  isSpectating: false,
};
const positions = {
  '266': ['TOP'],
  '64': ['JUNGLE'],
  '238': ['MIDDLE'],
  '127': ['MIDDLE'],
} as const;
const positionsByKey = positions as unknown as Record<string, ('TOP' | 'JUNGLE' | 'MIDDLE')[]>;

console.log('정상 세션');
const d = normalizeDraft(ranked);
check('깨진 묶음 없음', d.degraded.length === 0, d.degraded.join(','));
check('내 포지션 소문자 → MIDDLE', d.myPosition === 'MIDDLE');
check('내 칸 표시', d.allies[2].isMe && !d.allies[0].isMe);
check('확정 픽 판별', d.allies[0].locked && !d.allies[2].locked && d.enemies[2].locked);
check(
  '밴 목록 (bans + 밴 액션)',
  same([...d.bannedIds].sort(), ['157', '90']),
  d.bannedIds.join(','),
);
check(
  '내 다음 행동 = 픽, 1턴 뒤',
  same(d.myAction, { type: 'pick', inProgress: false, turnsUntil: 1 }),
  JSON.stringify(d.myAction),
);
check(
  '단계 띠 문구',
  same(phaseLabel(d), { text: '내 픽까지 1턴', tone: 'pick' }),
  phaseLabel(d).text,
);

console.log('판단 로직');
const split = splitOpponents(d, positionsByKey);
check(
  '맞라인 추정 = 제드',
  same(split.lane, [{ key: '238', estimated: true }]),
  JSON.stringify(split.lane),
);
check('나머지 상대', same(split.others, ['266', '64']));
const ranked3 = rankCounters(['90', '127', '38'], d);
check('밴된 1순위 표시', ranked3.options[0].status === 'banned');
check('다음 순위 승격', ranked3.best === '127');
check('아군 확정 픽은 막힘', availability('122', d) === 'allyPicked');
check('상대 픽은 막힘', availability('266', d) === 'enemyPicked');
check('아직 아무도 안 고른 챔프', availability('38', d) === 'ok');
check('모두 막히면 best 없음', rankCounters(['90', '122'], d).best === null);

const known = normalizeDraft({
  ...ranked,
  theirTeam: ranked.theirTeam.map((c) => ({
    ...c,
    assignedPosition: c.cellId === 7 ? 'middle' : 'top',
  })),
});
check(
  'LCU 가 포지션을 주면 추정 안 함',
  same(splitOpponents(known, positionsByKey).lane, [{ key: '238', estimated: false }]),
);
const noPos = normalizeDraft({
  ...ranked,
  myTeam: ranked.myTeam.map((c) => ({ ...c, assignedPosition: '' })),
});
check('내 포지션 없으면 전원 나머지', splitOpponents(noPos, positionsByKey).lane.length === 0);

const myTurn = normalizeDraft({
  ...ranked,
  actions: [...ranked.actions.slice(0, 4), [act(2, 'pick', 0, false, true)]],
});
check('내 차례 진행 중', same(phaseLabel(myTurn), { text: '픽 단계 · 내 차례', tone: 'pick' }));

console.log('LCU 형식이 바뀐 경우 — 죽지 않고 깨진 부분만 꺼지는지');
const { actions, ...noActions } = ranked;
const renamed = normalizeDraft({ ...noActions, actionGroups: actions });
check(
  'actions 이름 변경 → actions 만 꺼짐',
  same(renamed.degraded, ['actions']),
  renamed.degraded.join(','),
);
check('  상대 픽은 그대로 (핵심 유지)', renamed.enemies.filter((s) => s.championId).length === 3);
check('  확정 여부는 championId 로 대신', renamed.allies[0].locked && !renamed.allies[2].locked);
check('  밴은 bans 로 계속', same([...renamed.bannedIds].sort(), ['157', '90']));
check(
  '  내 차례는 모름',
  renamed.myAction === null && phaseLabel(renamed).text === '밴·픽 진행 중',
);

const typeChanged = normalizeDraft({
  ...ranked,
  theirTeam: ranked.theirTeam.map((c) => ({ ...c, championId: String(c.championId) })),
});
check('상대 championId 가 문자열로 → theirTeam 꺼짐', typeChanged.degraded.includes('theirTeam'));
check(
  '  상대 없음으로 처리, 아군은 유지',
  typeChanged.enemies.length === 0 && typeChanged.allies.length === 5,
);

for (const junk of [null, undefined, 'oops', 42, [], { data: {} }]) {
  let ok = true;
  let parts = '';
  try {
    const r = normalizeDraft(junk);
    parts = r.degraded.join(',');
    ok = r.degraded.length === 5 && r.enemies.length === 0 && r.myAction === null;
  } catch (err) {
    ok = false;
    parts = String(err);
  }
  check(`엉뚱한 응답 ${JSON.stringify(junk) ?? 'undefined'} → throw 없이 전부 꺼짐`, ok, parts);
}

const nullPos = normalizeDraft({
  ...ranked,
  theirTeam: ranked.theirTeam.map((c) => ({ ...c, assignedPosition: null })),
  myTeam: ranked.myTeam.map((c, i) => ({
    ...c,
    assignedPosition: i === 2 ? 42 : c.assignedPosition,
  })),
});
check(
  '포지션이 null·숫자로 와도 팀은 유지 (부가 필드가 핵심을 못 죽임)',
  nullPos.degraded.length === 0 && nullPos.enemies.length === 5,
);
check('  그 포지션만 비움', nullPos.myPosition === null && nullPos.enemies[0].position === null);

const ofa = normalizeDraft({
  ...ranked,
  theirTeam: ranked.theirTeam.map((c) => ({ ...c, championId: 238 })),
});
const ofaSplit = splitOpponents(ofa, positionsByKey);
check('같은 챔피언 여럿이면 카드 하나', ofaSplit.lane.length + ofaSplit.others.length === 1);

console.log('진단 파일 식별값 삭제');
const withChat = redactIdentifiers({
  ...ranked,
  gameId: 7012345678,
  chatDetails: { mucJwtDto: { jwt: 'eyJsecret' }, multiUserChatPassword: 'pw123' },
}) as Record<string, unknown>;
check(
  'gameId·채팅 jwt·password 삭제',
  !JSON.stringify(withChat).match(/7012345678|eyJsecret|pw123/),
);
const red = redactIdentifiers(ranked) as typeof ranked;
check(
  'summonerId·gameName·puuid 삭제',
  !JSON.stringify(red).match(/me-ally|secret|"summonerId":111/),
);
check(
  '챔피언·포지션은 유지',
  red.myTeam[0].championId === 122 && red.myTeam[0].assignedPosition === 'top',
);

console.log('설정 파일 — 깨져도 앱이 떠야 한다');
const defaults = { autoShow: true, alwaysOnTop: true, dockRight: false };
for (const junk of [[], null, 'x', 3, { autoShow: 'yes', dockRight: true }]) {
  let r: unknown;
  try {
    r = parseSettings(junk);
  } catch (err) {
    r = String(err);
  }
  const expected =
    junk && typeof junk === 'object' && !Array.isArray(junk)
      ? { ...defaults, dockRight: true }
      : defaults;
  check(`설정 ${JSON.stringify(junk)} → throw 없이 기본값`, same(r, expected), JSON.stringify(r));
}

console.log(fail === 0 ? '\n전체 통과' : `\n${fail}건 실패`);
process.exit(fail ? 1 : 0);

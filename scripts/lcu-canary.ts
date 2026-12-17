/*
 * 롤 패치 후 LCU 형식이 바뀌었는지 확인하는 카나리아 검사.
 * 롤 클라이언트를 켠 상태에서 실행한다 — 챔프 선택 중에 돌리면 세션 형식까지 검사한다.
 *   npx tsx scripts/lcu-canary.ts
 * 소환사 식별값을 지운 응답을 .scratch/lcu-dumps/<시각>/ 에 남긴다 (gitignore).
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveLeagueLockfilePath } from '../electron/lcu/resolve-lockfile';
import { lcuGet, readCredentials } from '../electron/lcu/rest';
import { normalizeDraft, redactIdentifiers } from '../electron/lcu/normalize';

let fail = 0;
const check = (label: string, ok: boolean, extra = '') => {
  console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) fail++;
};

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const dumpDir = path.join('.scratch', 'lcu-dumps', stamp);
const dump = (name: string, body: unknown) => {
  fs.mkdirSync(dumpDir, { recursive: true });
  fs.writeFileSync(
    path.join(dumpDir, `${name}.json`),
    JSON.stringify(redactIdentifiers(body), null, 2),
  );
};

async function main(): Promise<void> {
  const lockfile = resolveLeagueLockfilePath();
  if (!lockfile) {
    console.log('롤 클라이언트가 실행 중이 아닙니다 — 켜고 다시 실행하세요.');
    process.exit(2);
  }
  const creds = readCredentials(lockfile);
  console.log(`락파일: ${lockfile} (port ${creds.port})`);

  console.log('\n연결·단계');
  const flow = await lcuGet(creds, '/lol-gameflow/v1/gameflow-phase');
  check(
    'gameflow-phase 응답',
    flow.ok && typeof flow.body === 'string',
    flow.ok ? String(flow.body) : flow.error,
  );
  const phase = flow.ok ? flow.body : null;

  console.log('\n챔프 선택 세션 (핵심 기능)');
  if (phase === 'ChampSelect') {
    const session = await lcuGet(creds, '/lol-champ-select/v1/session');
    if (!session.ok || session.status !== 200) {
      check('세션 응답', false, session.ok ? `HTTP ${session.status}` : session.error);
    } else {
      dump('champ-select-session', session.body);
      const draft = normalizeDraft(session.body);
      check(
        '모든 필드 묶음 해석',
        draft.degraded.length === 0,
        draft.degraded.join(', ') || '정상',
      );
      check('상대 팀 슬롯', draft.enemies.length > 0, `${draft.enemies.length}칸`);
      check(
        '아군 팀·내 칸',
        draft.allies.some((s) => s.isMe),
        `내 포지션 ${draft.myPosition ?? '없음'}`,
      );
      console.log(
        '  정규화 결과:',
        JSON.stringify({ ...draft, allies: draft.allies.length, enemies: draft.enemies.length }),
      );
    }
  } else {
    console.log(
      `  건너뜀 — 지금 단계 ${phase ?? '알 수 없음'}. 챔프 선택 중에 다시 실행하면 세션 형식까지 검사합니다.`,
    );
  }

  console.log('\n계정 데이터 (Phase 2 에서 쓸 예정)');
  const endpoints: [string, string, (b: unknown) => boolean][] = [
    ['mastery', '/lol-champion-mastery/v1/local-player/champion-mastery', Array.isArray],
    [
      'match-history',
      '/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=19',
      (b) => !!b && typeof b === 'object',
    ],
    ['pickable', '/lol-champions/v1/owned-champions-minimal', Array.isArray],
  ];
  for (const [name, url, shapeOk] of endpoints) {
    const res = await lcuGet(creds, url);
    if (res.ok) dump(name, res.body);
    check(
      name,
      res.ok && res.status === 200 && shapeOk(res.body),
      res.ok ? `HTTP ${res.status}` : res.error,
    );
  }

  if (fs.existsSync(dumpDir)) console.log(`\n덤프: ${dumpDir}`);
  console.log(
    fail === 0 ? '\n전체 통과' : `\n${fail}건 실패 — normalize.ts 의 스키마를 덤프와 대조하세요`,
  );
  process.exit(fail ? 1 : 0);
}

void main();

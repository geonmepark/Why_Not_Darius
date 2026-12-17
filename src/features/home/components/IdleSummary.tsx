'use client';

import Link from 'next/link';
import { useChampionByKey } from '@/hooks/useChampions';
import { usePlayerStore } from '@/store/player';
import { useCounterStore } from '@/store/counter';
import { computePool, mainPosition } from '@/lib/pool';
import { frequentUnregistered } from '@/lib/matchups';
import { POSITION_LABEL } from '@/types/champion';
import { ChampionAvatar } from '@/features/setup/components/ChampionAvatar';

/** 연결됐지만 챔프 선택 전 — 오늘의 내 주력과 카운터 등록 현황 */
export function IdleSummary() {
  const profile = usePlayerStore((s) => s.player.profile);
  const pool = usePlayerStore((s) => s.pool);
  const counters = useCounterStore((s) => s.counters);
  const records = usePlayerStore((s) => s.player.matchups);
  const counterCount = Object.keys(counters).length;
  const { byKey, positionsByKey } = useChampionByKey();

  const position = mainPosition(profile, positionsByKey);
  const missing = frequentUnregistered(
    records,
    positionsByKey,
    (key) => (counters[byKey[key]?.id ?? ''] ?? []).length > 0,
  ).filter((k) => byKey[k]);
  const top = position
    ? computePool(position, profile, pool, positionsByKey, 3).filter((e) => byKey[e.key])
    : [];

  return (
    <div className="flex flex-col gap-3">
      {top.length > 0 && position && (
        <div className="rounded-xl border border-zinc-700 bg-zinc-800 p-4">
          <p className="mb-3 flex justify-between text-xs text-zinc-400">
            <span>오늘의 내 주력 · {POSITION_LABEL[position]}</span>
            <span className="text-zinc-500">최근 {profile?.games.length ?? 0}판 기준</span>
          </p>
          <div className="flex flex-col gap-2.5">
            {top.map((e) => {
              const rate = e.games > 0 ? Math.round((e.wins / e.games) * 100) : null;
              return (
                <div key={e.key} className="flex items-center gap-3">
                  <ChampionAvatar champion={byKey[e.key]} size="sm" className="rounded-md" />
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-zinc-100">
                      {byKey[e.key].name}
                      <span className="ml-2 text-xs font-normal text-zinc-400">
                        {e.games > 0 ? `${e.games}판` : '숙련도 높음'}
                      </span>
                    </p>
                    {rate !== null && (
                      <div className="mt-1 flex items-center gap-2 text-xs text-zinc-400">
                        <div className="h-1 w-20 overflow-hidden rounded bg-zinc-700">
                          <div className="h-full bg-blue-400" style={{ width: `${rate}%` }} />
                        </div>
                        {rate}%
                      </div>
                    )}
                  </div>
                  {e.pinned && (
                    <span className="rounded-md bg-blue-900 px-2 py-0.5 text-xs text-blue-50">
                      고정
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Link
        href="/app/setup"
        className="flex items-center justify-between rounded-xl border border-zinc-800 px-4 py-3 text-sm hover:bg-zinc-900"
      >
        <span>
          <span className="font-semibold text-zinc-100">카운터 {counterCount}개 등록됨</span>
          {missing.length > 0 && (
            <span className="mt-1 flex flex-wrap items-center gap-1 text-xs text-zinc-400">
              자주 만난 상대 중 {missing.length}명은 카운터가 없어요
              {missing.slice(0, 5).map((k) => (
                <ChampionAvatar key={k} champion={byKey[k]} size="xs" className="rounded-sm" />
              ))}
            </span>
          )}
          {profile?.degraded.includes('history') && (
            <span className="block text-xs text-amber-300">
              최근 전적을 읽지 못했어요 — 롤 클라이언트가 바뀌었을 수 있어요
            </span>
          )}
        </span>
        <span className="text-blue-300">설정 ›</span>
      </Link>

      <p className="pt-4 text-center text-sm text-zinc-500">챔피언 선택 화면을 기다리는 중...</p>
    </div>
  );
}

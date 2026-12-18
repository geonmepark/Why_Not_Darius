'use client';

import Link from 'next/link';
import { ChevronRight, Plus } from 'lucide-react';
import { useLcuStore } from '@/store/lcu';
import { useChampionByKey } from '@/hooks/useChampions';
import { ChampionAvatar } from '@/features/setup/components/ChampionAvatar';
import { AVAILABILITY_LABEL, rankCounters, type LaneOpponent } from '@/lib/draft';
import type { Champion } from '@/types/champion';
import type { DraftState } from '../../../../electron/lcu/types';
import { cn } from '@/lib/utils';

export function CounterAlert({
  lane,
  others,
  foldOthers,
  poolKeys,
  counterKeysOf,
  winsAgainst,
}: {
  lane: LaneOpponent[];
  others: string[];
  /** 맞라인이 있거나 내 포지션을 알면 나머지 상대는 접는다 */
  foldOthers: boolean;
  /** 내 챔프 폭 — 카운터 중 내 주력에 "주력" 표시 */
  poolKeys: Set<string>;
  /** 상대 LCU 키 → 내가 정한 카운터의 LCU 키 (순위 순) */
  counterKeysOf: (key: string) => string[];
  /** 내 전적에서 이 상대에게 이긴 챔피언 — 카운터 미등록일 때 후보로 */
  winsAgainst: (key: string) => { key: string; wins: number }[];
}) {
  const draft = useLcuStore((s) => s.draft);
  const { byKey } = useChampionByKey();

  if (!draft) return null;
  if (lane.length === 0 && others.length === 0) {
    return (
      <div className="text-center text-zinc-500 py-8 text-sm">상대 챔피언 픽을 기다리는 중...</div>
    );
  }

  const featured: LaneOpponent[] =
    lane.length > 0 ? lane : foldOthers ? [] : others.map((key) => ({ key, estimated: false }));
  const folded = lane.length > 0 || foldOthers ? others : [];

  const card = (o: LaneOpponent, isLane: boolean) => {
    const opponent = byKey[o.key];
    if (!opponent) return null;
    return (
      <OpponentCard
        key={o.key}
        opponent={opponent}
        label={isLane ? (o.estimated ? '맞라인 · 추정' : '맞라인') : '상대 픽'}
        counterKeys={counterKeysOf(o.key)}
        championByKey={byKey}
        poolKeys={poolKeys}
        winningPicks={winsAgainst(o.key)}
        draft={draft}
      />
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {featured.map((o) => card(o, lane.length > 0))}
      {folded.length > 0 && (
        <details className="group rounded-xl border border-zinc-800 px-4 py-3">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm text-zinc-400">
            <ChevronRight className="size-4 transition-transform group-open:rotate-90" />
            {lane.length > 0 ? '다른 상대' : '상대 픽'} {folded.length}명
            {folded.map(
              (key) =>
                byKey[key] && (
                  <ChampionAvatar
                    key={key}
                    champion={byKey[key]}
                    size="xs"
                    className="rounded-sm"
                  />
                ),
            )}
          </summary>
          <div className="mt-3 flex flex-col gap-3">
            {folded.map((key) => card({ key, estimated: false }, false))}
          </div>
        </details>
      )}
    </div>
  );
}

function OpponentCard({
  opponent,
  label,
  counterKeys,
  championByKey,
  poolKeys,
  winningPicks,
  draft,
}: {
  opponent: Champion;
  label: string;
  counterKeys: string[];
  championByKey: Record<string, Champion>;
  poolKeys: Set<string>;
  winningPicks: { key: string; wins: number }[];
  draft: DraftState;
}) {
  const { options, best } = rankCounters(counterKeys, draft);

  return (
    <div className="bg-zinc-800 rounded-xl p-4 border border-zinc-700">
      <div className="flex items-center gap-3 mb-4">
        <ChampionAvatar champion={opponent} size="lg" className="rounded-md ring-2 ring-red-500" />
        <div>
          <p className="text-xs text-zinc-400 mb-0.5">{label}</p>
          <p className="font-bold text-zinc-100 text-lg">{opponent.name}</p>
        </div>
      </div>

      {options.length === 0 ? (
        <div>
          <p className="text-xs text-zinc-400 mb-2">{opponent.name} 카운터가 아직 없어요</p>
          <div className="flex gap-3 mb-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="flex size-12 items-center justify-center rounded-md border-2 border-dashed border-zinc-600"
              >
                <Plus className="size-4 text-zinc-500" />
              </div>
            ))}
          </div>
          {winningPicks.some((w) => championByKey[w.key]) && (
            <div className="mb-3">
              <p className="mb-1.5 text-xs text-zinc-400">
                내 전적에서 {opponent.name} 상대로 이긴 챔피언
              </p>
              <div className="flex flex-wrap gap-2">
                {winningPicks.map((w) =>
                  championByKey[w.key] ? (
                    <span
                      key={w.key}
                      className="flex items-center gap-1.5 rounded-md bg-zinc-900 px-2 py-1 text-xs text-zinc-200"
                    >
                      <ChampionAvatar
                        champion={championByKey[w.key]}
                        size="xs"
                        className="rounded-sm"
                      />
                      {championByKey[w.key].name} {w.wins}승
                    </span>
                  ) : null,
                )}
              </div>
            </div>
          )}
          <Link
            href={`/app/setup?opponent=${encodeURIComponent(opponent.id)}`}
            className="block rounded-lg bg-blue-600 py-2 text-center text-sm font-semibold text-white hover:bg-blue-500"
          >
            {opponent.name} 카운터 등록하기
          </Link>
        </div>
      ) : (
        <div>
          <p className="text-xs text-zinc-400 mb-2">
            {best ? '추천 카운터픽' : '등록한 카운터를 지금은 모두 고를 수 없어요'}
          </p>
          <div className="flex gap-3">
            {options.map((o) => {
              const c = championByKey[o.key];
              if (!c) return null;
              const isBest = o.key === best;
              return (
                <div key={o.key} className="flex w-16 flex-col items-center gap-1.5 text-center">
                  <div className={cn('relative', isBest && 'ring-2 ring-blue-400 rounded-md')}>
                    <ChampionAvatar
                      champion={c}
                      size="lg"
                      className={cn('rounded-md', o.status !== 'ok' && 'grayscale opacity-40')}
                    />
                    {isBest && (
                      <span className="absolute -top-1.5 -right-1.5 bg-blue-500 text-white text-[10px] font-bold px-1 rounded">
                        1순위
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-zinc-300">{c.name}</span>
                  {poolKeys.has(o.key) && o.status === 'ok' && (
                    <span className="rounded bg-zinc-700 px-1 text-[10px] text-zinc-200">주력</span>
                  )}
                  {o.status !== 'ok' ? (
                    <span className="text-[11px] text-red-400">{AVAILABILITY_LABEL[o.status]}</span>
                  ) : (
                    isBest &&
                    o.rank > 1 && <span className="text-[11px] text-blue-400">1순위 승격</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

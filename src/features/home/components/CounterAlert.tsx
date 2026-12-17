'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { ChevronRight, Plus } from 'lucide-react';
import { useLcuStore } from '@/store/lcu';
import { useCounterStore } from '@/store/counter';
import { useChampionMap } from '@/hooks/useChampions';
import { ChampionAvatar } from '@/features/setup/components/ChampionAvatar';
import { AVAILABILITY_LABEL, rankCounters, splitOpponents, type LaneOpponent } from '@/lib/draft';
import type { Champion } from '@/types/champion';
import type { DraftState } from '../../../../electron/lcu/types';
import { cn } from '@/lib/utils';

export function CounterAlert({ championByKey }: { championByKey: Record<string, Champion> }) {
  const draft = useLcuStore((s) => s.draft);
  const counters = useCounterStore((s) => s.counters);
  const championById = useChampionMap();

  const positionsByKey = useMemo(
    () => Object.fromEntries(Object.entries(championByKey).map(([key, c]) => [key, c.positions])),
    [championByKey],
  );

  if (!draft) return null;
  const { lane, others } = splitOpponents(draft, positionsByKey);

  if (lane.length === 0 && others.length === 0) {
    return (
      <div className="text-center text-zinc-500 py-8 text-sm">상대 챔피언 픽을 기다리는 중...</div>
    );
  }

  // 맞라인을 모르면(내 포지션 없음·후보 없음) 지금까지처럼 상대 전원을 펼친다
  const featured: LaneOpponent[] =
    lane.length > 0 ? lane : others.map((key) => ({ key, estimated: false }));
  const folded = lane.length > 0 ? others : [];

  const card = (o: LaneOpponent, isLane: boolean) => {
    const opponent = championByKey[o.key];
    if (!opponent) return null;
    // LCU 키("266") ↔ 카운터 저장 키(DDragon id "Aatrox")를 여기서 잇는다
    const counterKeys = (counters[opponent.id] ?? []).flatMap((id) => championById[id]?.key ?? []);
    return (
      <OpponentCard
        key={o.key}
        opponent={opponent}
        label={isLane ? (o.estimated ? '맞라인 · 추정' : '맞라인') : '상대 픽'}
        counterKeys={counterKeys}
        championByKey={championByKey}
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
            다른 상대 {folded.length}명
            {folded.map(
              (key) =>
                championByKey[key] && (
                  <ChampionAvatar
                    key={key}
                    champion={championByKey[key]}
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
  draft,
}: {
  opponent: Champion;
  label: string;
  counterKeys: string[];
  championByKey: Record<string, Champion>;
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

'use client';

import { useMemo, useState } from 'react';
import { Pin, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useIsElectron } from '@/hooks/useIsElectron';
import { useChampionByKey, useChampions } from '@/hooks/useChampions';
import { savePool, usePlayerStore } from '@/store/player';
import { computePool, mainPosition, toggleExclude, togglePin } from '@/lib/pool';
import { POSITION_LABEL, POSITIONS, type Position } from '@/types/champion';
import { ChampionAvatar } from './ChampionAvatar';
import { cn } from '@/lib/utils';

const formatMastery = (points: number) =>
  points >= 10_000 ? `${Math.round(points / 10_000)}만` : points.toLocaleString();

export function ChampionPoolPanel() {
  const isElectron = useIsElectron();
  const profile = usePlayerStore((s) => s.player.profile);
  const pool = usePlayerStore((s) => s.pool);
  const { byKey, positionsByKey } = useChampionByKey();
  const { data: champions } = useChampions();
  const [chosen, setChosen] = useState<Position | null>(null);
  const [query, setQuery] = useState('');

  const position = chosen ?? mainPosition(profile, positionsByKey) ?? 'MIDDLE';
  const entries = useMemo(
    () => computePool(position, profile, pool, positionsByKey, 10),
    [position, profile, pool, positionsByKey],
  );

  if (!isElectron) {
    return <p className="text-sm text-zinc-400">내 챔프 폭은 데스크톱 앱에서만 쓸 수 있어요.</p>;
  }

  const save = async (next: typeof pool) => {
    if (!(await savePool(next))) toast.error('내 챔프 폭을 저장하지 못했어요');
  };

  const listed = new Set(entries.map((e) => e.key));
  const q = query.trim().toLowerCase();
  const results = q
    ? (champions ?? [])
        .filter((c) => c.name.toLowerCase().includes(q) && !listed.has(c.key))
        .slice(0, 8)
    : [];
  const historyBroken = profile?.degraded.includes('history');

  return (
    <div className="flex flex-col gap-4">
      <Tabs value={position} onValueChange={(v) => setChosen(v as Position)}>
        <TabsList className="w-full bg-zinc-800 h-10">
          {POSITIONS.map((pos) => (
            <TabsTrigger key={pos} value={pos} className="flex-1 text-sm">
              {POSITION_LABEL[pos]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <p className="text-xs text-zinc-400">
        {!profile
          ? '롤 클라이언트에 연결되면 최근 전적과 숙련도로 채워져요. 고정은 지금도 할 수 있어요.'
          : historyBroken
            ? '롤 업데이트로 최근 전적을 읽지 못했어요. 숙련도와 고정한 챔피언으로만 보여 드려요.'
            : `최근 ${profile.games.length}판과 숙련도로 자동 구성해요. 고정한 챔피언이 추천에서 항상 먼저예요.`}
      </p>

      <div className="flex flex-col">
        {entries.length === 0 && (
          <p className="py-6 text-center text-sm text-zinc-500">
            이 라인 기록이 아직 없어요. 아래에서 챔피언을 찾아 고정해 보세요.
          </p>
        )}
        {entries.map((e) => {
          const c = byKey[e.key];
          if (!c) return null;
          const rate = e.games > 0 ? Math.round((e.wins / e.games) * 100) : null;
          return (
            <div key={e.key} className="flex items-center gap-3 border-b border-zinc-800 py-2.5">
              <ChampionAvatar champion={c} size="sm" className="rounded-md" />
              <div className="flex-1">
                <p className="text-sm font-medium text-zinc-100">
                  {c.name}
                  <span className="ml-2 text-xs font-normal text-zinc-400">
                    {e.games > 0 ? `${e.games}판` : '이 라인 0판'}
                    {e.mastery > 0 && ` · 숙련도 ${formatMastery(e.mastery)}`}
                  </span>
                </p>
                {rate !== null && (
                  <div className="mt-1 flex items-center gap-2 text-xs text-zinc-400">
                    <div className="h-1 w-20 overflow-hidden rounded bg-zinc-800">
                      <div className="h-full bg-blue-400" style={{ width: `${rate}%` }} />
                    </div>
                    {rate}%
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => void save(togglePin(pool, position, e.key))}
                className={cn(
                  'flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs',
                  e.pinned
                    ? 'border-blue-900 bg-blue-900 text-blue-50'
                    : 'border-zinc-700 text-zinc-400 hover:text-zinc-100',
                )}
              >
                <Pin className="size-3" />
                {e.pinned ? '고정됨' : '고정'}
              </button>
              <button
                type="button"
                aria-label={`${c.name} 추천에서 제외`}
                onClick={() => void save(toggleExclude(pool, e.key))}
                className="rounded-md p-1.5 text-zinc-500 hover:text-zinc-100"
              >
                <X className="size-4" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 w-4 h-4" />
        <Input
          id="pool-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`${POSITION_LABEL[position]}에 고정할 챔피언 찾기`}
          className="pl-9 bg-zinc-800 border-zinc-700 text-zinc-100 placeholder:text-zinc-500"
        />
      </div>
      {results.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {results.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => {
                void save(togglePin(pool, position, c.key));
                setQuery('');
              }}
              className="flex items-center gap-2 rounded-lg bg-zinc-800 px-2 py-1.5 text-sm text-zinc-200 hover:bg-zinc-700"
            >
              <ChampionAvatar champion={c} size="xs" className="rounded-sm" />
              {c.name}
            </button>
          ))}
        </div>
      )}

      {pool.excluded.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
          제외됨
          {pool.excluded.map((key) =>
            byKey[key] ? (
              <button
                key={key}
                type="button"
                onClick={() => void save(toggleExclude(pool, key))}
                className="flex items-center gap-1 rounded-md border border-zinc-800 px-2 py-1 hover:text-zinc-200"
                title="되돌리기"
              >
                <ChampionAvatar champion={byKey[key]} size="xs" className="rounded-sm grayscale" />
                {byKey[key].name} 되돌리기
              </button>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}

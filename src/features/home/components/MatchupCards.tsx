'use client';

import type { BanSuggestion, Record2 } from '@/lib/matchups';
import type { Champion, Position } from '@/types/champion';
import { POSITION_LABEL } from '@/types/champion';
import { ChampionAvatar } from '@/features/setup/components/ChampionAvatar';

function WinLossBar({ wins, losses }: Record2) {
  const total = wins + losses;
  return (
    <div className="mt-1 flex h-1.5 w-24 overflow-hidden rounded bg-zinc-700">
      <div className="bg-blue-400" style={{ width: `${(wins / total) * 100}%` }} />
      <div className="bg-red-500" style={{ width: `${(losses / total) * 100}%` }} />
    </div>
  );
}

/** 내 밴 차례 — 주 라인에서 내가 많이 진 상대 */
export function BanCard({
  suggestions,
  position,
  recordCount,
  byKey,
}: {
  suggestions: BanSuggestion[];
  position: Position;
  recordCount: number;
  byKey: Record<string, Champion>;
}) {
  return (
    <div className="rounded-xl border border-zinc-700 bg-zinc-800 p-4">
      <p className="mb-3 flex justify-between text-xs text-zinc-400">
        <span>밴 추천</span>
        <span className="text-zinc-500">{POSITION_LABEL[position]}에서 내가 진 상대</span>
      </p>
      {suggestions.length === 0 ? (
        <p className="text-sm text-zinc-400">
          {recordCount === 0
            ? '게임이 끝날 때마다 맞라인 전적이 쌓여요. 같은 상대를 3판 이상 만나면 여기 밴 추천이 나와요.'
            : `아직 3판 넘게 지고 있는 상대가 없어요. (기록 ${recordCount}판)`}
        </p>
      ) : (
        suggestions.map((s, i) =>
          byKey[s.key] ? (
            <div
              key={s.key}
              className={
                i > 0
                  ? 'mt-3 flex items-center gap-3 border-t border-zinc-700 pt-3'
                  : 'flex items-center gap-3'
              }
            >
              <ChampionAvatar
                champion={byKey[s.key]}
                size={i === 0 ? 'md' : 'sm'}
                className="rounded-md ring-2 ring-red-500"
              />
              <div className="flex-1">
                <p className="text-sm font-semibold text-zinc-100">{byKey[s.key].name}</p>
                <WinLossBar wins={s.wins} losses={s.losses} />
              </div>
              <span className="text-sm text-zinc-300">
                {s.wins}승 {s.losses}패
              </span>
            </div>
          ) : null,
        )
      )}
    </div>
  );
}

/** 내 픽 확정 후 — 이 판의 매치업과 내 전적 */
export function MatchupCard({
  me,
  opponent,
  estimated,
  withChampion,
  overall,
}: {
  me: Champion;
  opponent: Champion | null;
  estimated: boolean;
  withChampion: Record2;
  overall: Record2;
}) {
  const played = withChampion.wins + withChampion.losses;
  return (
    <div className="rounded-xl border border-zinc-700 bg-zinc-800 p-4">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
        <div className="flex flex-col items-center gap-2">
          <ChampionAvatar champion={me} size="lg" className="rounded-md ring-2 ring-blue-400" />
          <span className="text-xs text-zinc-300">나 · {me.name}</span>
        </div>
        <span className="text-sm font-extrabold text-zinc-500">VS</span>
        <div className="flex flex-col items-center gap-2">
          {opponent ? (
            <>
              <ChampionAvatar
                champion={opponent}
                size="lg"
                className="rounded-md ring-2 ring-red-500"
              />
              <span className="text-xs text-zinc-300">
                {opponent.name}
                {estimated && ' (추정)'}
              </span>
            </>
          ) : (
            <span className="text-xs text-zinc-500">맞라인 미확인</span>
          )}
        </div>
      </div>
      {opponent && (
        <div className="mt-4 border-t border-zinc-700 pt-3">
          <p className="text-xs text-zinc-400">이 매치업 내 전적</p>
          {played === 0 ? (
            <p className="mt-1 text-sm text-zinc-300">
              {me.name}로 {opponent.name}을 만난 건 첫 기록이에요.
            </p>
          ) : (
            <p className="mt-1 text-2xl font-extrabold text-zinc-100">
              {withChampion.wins}승 {withChampion.losses}패
            </p>
          )}
          {overall.wins + overall.losses > played && (
            <p className="mt-1 text-xs text-zinc-500">
              {opponent.name} 상대 전체 {overall.wins}승 {overall.losses}패
            </p>
          )}
        </div>
      )}
      <p className="mt-3 text-xs text-zinc-500">게임이 끝나면 승패가 자동으로 기록돼요.</p>
    </div>
  );
}

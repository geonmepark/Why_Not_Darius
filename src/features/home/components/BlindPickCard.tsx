'use client';

import Link from 'next/link';
import type { Candidate, TeamComp } from '@/lib/recommend';
import type { Champion } from '@/types/champion';
import { ChampionAvatar } from '@/features/setup/components/ChampionAvatar';

const PART_LABEL = [
  ['skill', '숙련'],
  ['safety', '안정성'],
  ['comp', '조합'],
] as const;

/** 맞라인을 모를 때의 선픽 추천. 1순위만 크게, 이유는 최대 2개, 점수 출처는 세 막대로 */
export function BlindPickCard({
  title,
  note,
  candidates,
  byKey,
}: {
  title: string;
  note?: string;
  candidates: Candidate[];
  byKey: Record<string, Champion>;
}) {
  const [first, ...rest] = candidates;
  return (
    <div className="rounded-xl border border-zinc-700 bg-zinc-800 p-4">
      <p className="mb-3 flex justify-between gap-2 text-xs text-zinc-400">
        <span>{title}</span>
        {note && <span className="text-zinc-500">{note}</span>}
      </p>
      {!first ? (
        <p className="text-sm text-zinc-400">
          추천할 내 주력이 없어요.{' '}
          <Link href="/app/setup" className="text-blue-300 underline underline-offset-2">
            내 챔프 폭에서 고정
          </Link>
          해 두면 여기 나와요.
        </p>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <div className="relative rounded-md ring-2 ring-blue-400">
              <ChampionAvatar champion={byKey[first.key]} size="md" className="rounded-md" />
              <span className="absolute -top-1.5 -right-1.5 rounded bg-blue-500 px-1 text-[10px] font-bold text-white">
                1
              </span>
            </div>
            <div className="flex-1">
              <p className="text-base font-bold text-zinc-100">{byKey[first.key].name}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {first.reasons.map((r, i) => (
                  <span
                    key={r}
                    className={
                      i === 0
                        ? 'rounded-full bg-zinc-700 px-2 py-0.5 text-xs text-zinc-200'
                        : 'rounded-full bg-blue-950 px-2 py-0.5 text-xs text-blue-200'
                    }
                  >
                    {r}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {PART_LABEL.map(([k, label]) => (
              <div key={k} className="text-xs text-zinc-400">
                {label}
                <div className="mt-1 h-1 overflow-hidden rounded bg-zinc-700">
                  <div
                    className="h-full bg-blue-400"
                    style={{ width: `${Math.round(first.parts[k] * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          {rest.map((c) => (
            <div key={c.key} className="mt-3 flex items-center gap-3 border-t border-zinc-700 pt-3">
              <ChampionAvatar champion={byKey[c.key]} size="sm" className="rounded-md" />
              <div>
                <p className="text-sm font-semibold text-zinc-100">{byKey[c.key].name}</p>
                <p className="text-xs text-zinc-400">{c.reasons.join(' · ')}</p>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export function TeamCompCard({ comp }: { comp: TeamComp }) {
  if (comp.apShare === null) return null;
  const ap = Math.round(comp.apShare * 100);
  return (
    <div className="rounded-xl border border-zinc-700 bg-zinc-800 p-4">
      <p className="mb-2 flex justify-between text-xs text-zinc-400">
        <span>아군 조합</span>
        <span className="text-zinc-500">확정 {comp.lockedAllies}명</span>
      </p>
      <div className="flex h-2 overflow-hidden rounded bg-zinc-700">
        <div className="bg-zinc-300" style={{ width: `${100 - ap}%` }} />
        <div className="bg-blue-400" style={{ width: `${ap}%` }} />
      </div>
      <p className="mt-1.5 flex justify-between text-xs text-zinc-400">
        <span>AD {100 - ap}%</span>
        <span>AP {ap}%</span>
      </p>
      {comp.warnings.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {comp.warnings.map((w) => (
            <span key={w} className="rounded-full bg-amber-950 px-2 py-0.5 text-xs text-amber-200">
              {w}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

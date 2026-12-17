'use client';

import { useLcuStore } from '@/store/lcu';
import { useCounterStore } from '@/store/counter';
import { usePlayerStore } from '@/store/player';
import { useChampionByKey, useChampionMap } from '@/hooks/useChampions';
import { rankCounters, splitOpponents } from '@/lib/draft';
import { computePool, mainPosition } from '@/lib/pool';
import { recommendBlindPicks, teamComp } from '@/lib/recommend';
import { POSITION_LABEL } from '@/types/champion';
import { CounterAlert } from './CounterAlert';
import { BlindPickCard, TeamCompCard } from './BlindPickCard';

/**
 * 챔프 선택 중 어떤 카드를 띄울지 정한다.
 * - 맞라인 공개: 카운터. 고를 수 있는 카운터가 하나도 없으면 내 주력 추천을 덧붙인다
 * - 맞라인 미공개: 선픽 추천 + 아군 조합, 다른 상대는 접는다
 * - 내 포지션을 모르면(일반·칼바람): 지금까지처럼 상대 전원 카운터
 */
export function ChampSelectView() {
  const draft = useLcuStore((s) => s.draft);
  const counters = useCounterStore((s) => s.counters);
  const profile = usePlayerStore((s) => s.player.profile);
  const pool = usePlayerStore((s) => s.pool);
  const { byKey, positionsByKey } = useChampionByKey();
  const byId = useChampionMap();

  if (!draft) return null;
  const { lane, others } = splitOpponents(draft, positionsByKey);
  const me = draft.allies.find((s) => s.isMe);
  const meLocked = !!me?.locked && !!me.championId;
  const position = draft.myPosition ?? mainPosition(profile, positionsByKey);
  const poolKeys = new Set(
    position ? computePool(position, profile, pool, positionsByKey, 12).map((e) => e.key) : [],
  );

  const recommend = () =>
    position
      ? recommendBlindPicks({ draft, position, profile, pool, counters, byKey, positionsByKey })
      : [];

  const counterKeysOf = (key: string) =>
    (counters[byKey[key]?.id ?? ''] ?? []).flatMap((id) => byId[id]?.key ?? []);
  const laneHasPickable = lane.some((o) => rankCounters(counterKeysOf(o.key), draft).best);

  const counterAlert = (
    <CounterAlert
      lane={lane}
      others={others}
      foldOthers={lane.length > 0 || draft.myPosition !== null}
      poolKeys={poolKeys}
      counterKeysOf={counterKeysOf}
    />
  );

  if (lane.length > 0) {
    return (
      <div className="flex flex-col gap-3">
        {counterAlert}
        {!meLocked && !laneHasPickable && (
          <BlindPickCard
            title="고를 수 있는 카운터가 없어요 — 대신 내 주력에서"
            candidates={recommend()}
            byKey={byKey}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {!meLocked && position && (
        <>
          <BlindPickCard
            title="선픽 추천"
            note={`상대 ${POSITION_LABEL[position]} 미공개`}
            candidates={recommend()}
            byKey={byKey}
          />
          <TeamCompCard comp={teamComp(draft, byKey)} />
        </>
      )}
      {counterAlert}
    </div>
  );
}

'use client';

import { useLcuStore } from '@/store/lcu';
import { ChampionAvatar } from '@/features/setup/components/ChampionAvatar';
import { phaseLabel, type PhaseTone } from '@/lib/draft';
import { POSITION_LABEL, type Champion } from '@/types/champion';
import type { DraftSlot } from '../../../../electron/lcu/types';
import { cn } from '@/lib/utils';

const TONE_CLASS: Record<PhaseTone, string> = {
  ban: 'bg-red-900 text-red-50',
  pick: 'bg-blue-900 text-blue-50',
  idle: 'bg-zinc-800 text-zinc-200',
};

/** 단계 띠 + 드래프트 바 — 챔프 선택 화면 맨 위에 공통으로 붙는다 */
export function DraftHeader({ championByKey }: { championByKey: Record<string, Champion> }) {
  const draft = useLcuStore((s) => s.draft);
  if (!draft) return null;

  const { text, tone } = phaseLabel(draft);
  const banned = draft.bannedIds.flatMap((key) => championByKey[key] ?? []);

  return (
    <div className="border-b border-zinc-800">
      <div
        className={cn(
          'flex items-center justify-between px-5 py-2 text-sm font-semibold',
          TONE_CLASS[tone],
        )}
      >
        <span>{text}</span>
        {draft.myPosition && <span>{POSITION_LABEL[draft.myPosition]}</span>}
      </div>
      <div className="flex flex-col gap-1.5 px-5 py-3">
        {draft.allies.length > 0 && (
          <TeamRow label="아군" slots={draft.allies} championByKey={championByKey} ally />
        )}
        {draft.enemies.length > 0 && (
          <TeamRow label="상대" slots={draft.enemies} championByKey={championByKey} />
        )}
        {banned.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="w-8 text-xs text-zinc-500">밴</span>
            {banned.map((c) => (
              <ChampionAvatar
                key={c.key}
                champion={c}
                size="xs"
                className="rounded-sm grayscale opacity-50"
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TeamRow({
  label,
  slots,
  championByKey,
  ally = false,
}: {
  label: string;
  slots: DraftSlot[];
  championByKey: Record<string, Champion>;
  ally?: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-8 text-xs text-zinc-400">{label}</span>
      {slots.map((slot) => {
        const champion = slot.championId ? championByKey[slot.championId] : undefined;
        return (
          <div
            key={slot.cellId}
            className={cn(
              'flex size-8 items-center justify-center rounded-md border bg-zinc-900 text-xs font-bold text-blue-400',
              slot.isMe
                ? 'border-dashed border-blue-400'
                : ally
                  ? 'border-blue-900'
                  : 'border-red-900',
            )}
          >
            {champion ? (
              <ChampionAvatar
                champion={champion}
                size="sm"
                className={cn('rounded-[5px]', !slot.locked && 'opacity-50')}
              />
            ) : (
              slot.isMe && '나'
            )}
          </div>
        );
      })}
    </div>
  );
}

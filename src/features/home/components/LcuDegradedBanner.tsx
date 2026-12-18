'use client';

import { TriangleAlert } from 'lucide-react';
import { useLcuStore } from '@/store/lcu';
import { useIsElectron } from '@/hooks/useIsElectron';
import type { DraftPart } from '../../../../electron/lcu/types';

/** 화면에 드러나는 묶음만 알린다. 밴 목록·단계 이름은 진단 파일에만 남긴다 */
const VISIBLE_PART_LABEL: Partial<Record<DraftPart, string>> = {
  theirTeam: '상대 픽',
  myTeam: '아군·내 포지션',
  actions: '밴·픽 순서',
};

/**
 * 롤 패치로 LCU 형식이 바뀌어 일부를 못 읽었을 때. 앱이 멈춘 게 아니라
 * 어떤 표시가 빠졌는지, 무엇은 계속 되는지를 알려 고장으로 오해하지 않게 한다.
 */
export function LcuDegradedBanner() {
  // 선택자에서 새 배열을 만들면 매번 다른 값이 되어 무한 렌더가 난다 — draft 를 통째로 고른다
  const draft = useLcuStore((s) => s.draft);
  const degraded = draft?.degraded ?? [];
  const isElectron = useIsElectron();

  const labels = degraded.flatMap((part) => VISIBLE_PART_LABEL[part] ?? []);
  if (labels.length === 0) return null;

  const coreBroken = degraded.includes('theirTeam');

  return (
    <div className="flex items-start gap-2 border-b border-amber-500/30 bg-amber-500/10 px-5 py-2.5 text-sm text-amber-100">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <div className="flex-1">
        <p>
          롤 업데이트로 <span className="font-semibold">{labels.join(', ')}</span> 정보를 읽지
          못했어요.{' '}
          {coreBroken
            ? '이번 판은 카운터를 띄울 수 없어요. 앱 업데이트로 고쳐질 예정이에요.'
            : '카운터 표시는 계속 돼요. 일부 표시만 빠져요.'}
        </p>
        {isElectron && (
          <button
            type="button"
            onClick={() => void window.electronApi!.revealDiagnostics()}
            className="mt-1 text-xs text-amber-300 underline underline-offset-2"
          >
            진단 파일 열기 (문의할 때 보내 주세요 · 소환사 정보는 지워져 있어요)
          </button>
        )}
      </div>
    </div>
  );
}

'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLcuStore } from '@/store/lcu';
import { useAppVersion, useUpdatedNotice } from '@/hooks/useAppVersion';
import { AppVersion } from '@/components/common/AppVersion';
import { useChampions } from '@/hooks/useChampions';
import type { Champion } from '@/types/champion';
import { LcuStatusBadge } from './LcuStatusBadge';
import { CounterAlert } from './CounterAlert';
import { UpdateBanner } from './UpdateBanner';
import { DraftHeader } from './DraftHeader';
import { LcuDegradedBanner } from './LcuDegradedBanner';

export function HomePageClient() {
  const status = useLcuStore((s) => s.status);
  // 챔프 선택 세션이 살아 있는 동안 값이 있다 — 단계 이름을 못 읽어도 화면은 뜬다
  const inChampSelect = useLcuStore((s) => s.draft !== null);
  const version = useAppVersion();
  useUpdatedNotice(version);
  const { data: champions, isError: championsFailed } = useChampions();

  // LCU 숫자 키("266") → 챔피언
  const championByKey = useMemo<Record<string, Champion>>(
    () => Object.fromEntries((champions ?? []).map((c) => [c.key, c])),
    [champions],
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <UpdateBanner />

      <header className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
        <div className="flex items-center gap-3">
          <span className="font-bold text-base text-blue-400">Wanatda</span>
          <LcuStatusBadge />
        </div>
        <Button asChild variant="ghost" size="icon" className="text-zinc-400 hover:text-zinc-100">
          <Link href="/app/setup">
            <Settings className="w-5 h-5" />
          </Link>
        </Button>
      </header>

      {status !== 'disconnected' && inChampSelect && (
        <>
          <LcuDegradedBanner />
          <DraftHeader championByKey={championByKey} />
        </>
      )}

      <main className="flex-1 px-5 py-6">
        {status === 'disconnected' ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
            <p className="text-zinc-400">League of Legends 클라이언트를 실행해주세요</p>
            <p className="text-zinc-600 text-sm">클라이언트 실행 시 자동으로 연결됩니다</p>
          </div>
        ) : !inChampSelect ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <p className="text-zinc-400">챔피언 선택 화면을 기다리는 중...</p>
          </div>
        ) : !champions ? (
          <p className="text-center text-sm text-zinc-500 py-8">
            {championsFailed
              ? '챔피언 정보를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'
              : '챔피언 정보를 불러오는 중...'}
          </p>
        ) : (
          <CounterAlert championByKey={championByKey} />
        )}
      </main>

      <AppVersion className="px-5" />
    </div>
  );
}

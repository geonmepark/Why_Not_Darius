'use client';

import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useChampions, useChampionMap } from '@/hooks/useChampions';
import { useCounterStore } from '@/store/counter';
import { type Position } from '@/types/champion';
import { FilterBar } from './FilterBar';
import { ChampionGrid } from './ChampionGrid';
import { CounterPickerDialog } from './CounterPickerDialog';
import { CounterIoButtons } from './CounterIoButtons';
import { AppSettingsPanel } from './AppSettingsPanel';
import { ChampionPoolPanel } from './ChampionPoolPanel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AppVersion } from '@/components/common/AppVersion';

// 서버 렌더에선 false, 클라이언트에선 true — 구독할 외부 상태는 없다
const noopSubscribe = () => () => {};

// 다이얼로그는 이 배열이 바뀔 때 고르던 목록을 초기화한다 — 매 렌더 새 [] 를 넘기면 선택이 날아간다
const NO_COUNTERS: string[] = [];

export function SetupPageClient() {
  const { data: champions, isLoading, isError } = useChampions();
  const championMap = useChampionMap();
  const { counters, setCounters } = useCounterStore();

  // SSR hydration 가드
  const hasHydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );

  const [selectedPosition, setSelectedPosition] = useState<Position | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedOpponentId, setSelectedOpponentId] = useState<string | null>(null);

  // 포지션 변경 시 태그 필터 초기화
  const handlePositionChange = (position: Position | 'ALL') => {
    setSelectedPosition(position);
    setSelectedTags([]);
  };

  const availableTags = useMemo(() => {
    if (!champions) return [];
    const source =
      selectedPosition === 'ALL'
        ? champions
        : champions.filter((c) => c.positions.includes(selectedPosition));
    const tagSet = new Set(source.flatMap((c) => c.tags));
    return Array.from(tagSet).sort();
  }, [champions, selectedPosition]);

  const filteredChampions = useMemo(() => {
    if (!champions) return [];
    return champions.filter((c) => {
      const matchesPosition = selectedPosition === 'ALL' || c.positions.includes(selectedPosition);
      const matchesSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesTags =
        selectedTags.length === 0 || selectedTags.every((t) => c.tags.includes(t));
      return matchesPosition && matchesSearch && matchesTags;
    });
  }, [champions, selectedPosition, searchQuery, selectedTags]);

  const handleTagToggle = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const selectedOpponent = selectedOpponentId ? championMap[selectedOpponentId] : null;

  if (isError) {
    return (
      <div className="flex items-center justify-center h-64 text-zinc-400">
        챔피언 데이터를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start gap-3">
        <Button
          asChild
          variant="ghost"
          size="icon"
          aria-label="뒤로 가기"
          className="mt-0.5 shrink-0 text-zinc-400 hover:text-zinc-100"
        >
          <Link href="/app">
            <ArrowLeft className="w-5 h-5" />
          </Link>
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-zinc-100 mb-1">설정</h1>
          <p className="text-sm text-zinc-400">
            상대 챔피언별 카운터픽(최대 3개)과 챔프 선택 중 창 동작을 정해요.
          </p>
        </div>
        <CounterIoButtons />
      </div>

      <Tabs defaultValue="counters" className="gap-6">
        <TabsList className="w-full bg-zinc-800 h-10">
          <TabsTrigger value="counters" className="flex-1 text-sm">
            카운터
          </TabsTrigger>
          <TabsTrigger value="pool" className="flex-1 text-sm">
            내 챔프 폭
          </TabsTrigger>
          <TabsTrigger value="app" className="flex-1 text-sm">
            앱 설정
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pool">
          <ChampionPoolPanel />
        </TabsContent>

        <TabsContent value="app">
          <AppSettingsPanel />
        </TabsContent>

        <TabsContent value="counters" className="flex flex-col gap-6">
          <p className="text-sm text-zinc-400">
            챔피언을 클릭해서 그 챔피언을 상대할 때 고를 카운터픽을 정하세요.
          </p>
          <FilterBar
            selectedPosition={selectedPosition}
            onPositionChange={handlePositionChange}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedTags={selectedTags}
            onTagToggle={handleTagToggle}
            availableTags={availableTags}
          />

          <ChampionGrid
            champions={filteredChampions}
            counters={hasHydrated ? counters : {}}
            championMap={championMap}
            onSelectChampion={setSelectedOpponentId}
            isLoading={isLoading}
          />
        </TabsContent>
      </Tabs>

      <AppVersion />

      {/* 탭 밖에 둔다 — 탭 안이면 탭을 오갈 때마다 다시 마운트되어 선택 창이 또 열린다.
          useSearchParams 는 정적 export 에서 Suspense 경계가 필요하다 */}
      <Suspense>
        <OpenOpponentFromQuery onOpen={setSelectedOpponentId} />
      </Suspense>

      <CounterPickerDialog
        open={!!selectedOpponentId}
        onOpenChange={(open) => !open && setSelectedOpponentId(null)}
        opponent={selectedOpponent}
        currentCounterIds={
          hasHydrated && selectedOpponentId
            ? (counters[selectedOpponentId] ?? NO_COUNTERS)
            : NO_COUNTERS
        }
        allChampions={champions ?? []}
        onSave={(ids) => {
          if (selectedOpponentId) setCounters(selectedOpponentId, ids);
        }}
      />
    </div>
  );
}

/** 홈의 "카운터 등록하기"는 ?opponent=<DDragon id> 로 들어온다 — 그 상대의 선택 창을 바로 연다 */
function OpenOpponentFromQuery({ onOpen }: { onOpen: (id: string) => void }) {
  const opponentId = useSearchParams().get('opponent');
  useEffect(() => {
    if (opponentId) onOpen(opponentId);
  }, [opponentId, onOpen]);
  return null;
}

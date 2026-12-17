'use client';

import { useEffect } from 'react';
import { useLcuStore } from '@/store/lcu';
import { usePlayerStore } from '@/store/player';

export function useLcuSync(): void {
  const setStatus = useLcuStore((s) => s.setStatus);
  const setDraft = useLcuStore((s) => s.setDraft);
  const setPlayer = usePlayerStore((s) => s.setPlayer);
  const setPool = usePlayerStore((s) => s.setPool);

  useEffect(() => {
    const api = window.electronApi;
    if (!api) return; // 브라우저 개발 환경 (Electron 없이 next dev 실행 시)

    const unsubStatus = api.onLcuStatus((event) => {
      setStatus(event.status);
      if (event.status === 'disconnected') setDraft(null);
    });

    const unsubDraft = api.onLcuDraft(setDraft);
    const unsubPlayer = api.onPlayerData(setPlayer);

    // 리스너 등록 전에 이미 지나간 이벤트 복구 — 창은 뜨자마자 연결되지만
    // 이 훅은 Next 페이지가 로드된 뒤에야 실행되므로 첫 'connected'를 놓친다.
    let cancelled = false;
    void api.getSnapshot().then((snapshot) => {
      if (cancelled) return;
      setStatus(snapshot.status);
      setDraft(snapshot.draft);
    });
    void api.getPlayerData().then((data) => !cancelled && setPlayer(data));
    void api.getPool().then((pool) => !cancelled && setPool(pool));

    return () => {
      cancelled = true;
      unsubStatus();
      unsubDraft();
      unsubPlayer();
    };
  }, [setStatus, setDraft, setPlayer, setPool]);
}

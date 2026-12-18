import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { PlayerData, PoolFile } from '../../electron/api-types';

interface PlayerState {
  player: PlayerData;
  pool: PoolFile;
  setPlayer: (player: PlayerData) => void;
  setPool: (pool: PoolFile) => void;
}

/** LCU 계정 데이터(main 이 읽어 푸시)와 내 챔프 폭(pool.json) */
export const usePlayerStore = create<PlayerState>()(
  devtools(
    (set) => ({
      player: { profile: null, matchups: [] },
      pool: { version: 1, pinned: {}, excluded: [] },
      setPlayer: (player) => set({ player }, false, 'setPlayer'),
      setPool: (pool) => set({ pool }, false, 'setPool'),
    }),
    { name: 'PlayerStore' },
  ),
);

/** 저장은 main 이 검증한 값으로 store 를 갱신한다 — 실패하면 화면 값을 그대로 두고 알린다 */
export async function savePool(next: PoolFile): Promise<boolean> {
  const api = window.electronApi;
  if (!api) return false;
  try {
    usePlayerStore.getState().setPool(await api.setPool(next));
    return true;
  } catch (err) {
    console.error('[pool] 저장 실패', err);
    return false;
  }
}

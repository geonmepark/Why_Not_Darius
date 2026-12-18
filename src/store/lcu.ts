import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { DraftState, LcuStatus } from '../../electron/lcu/types';

interface LcuState {
  status: LcuStatus;
  /** 챔프 선택 중일 때만 값이 있다 */
  draft: DraftState | null;

  setStatus: (status: LcuStatus) => void;
  setDraft: (draft: DraftState | null) => void;
}

export const useLcuStore = create<LcuState>()(
  devtools(
    (set) => ({
      status: 'disconnected',
      draft: null,

      setStatus: (status) => set({ status }, false, 'setStatus'),
      setDraft: (draft) => set({ draft }, false, 'setDraft'),
    }),
    { name: 'LcuStore' },
  ),
);

export interface DDragonChampionImage {
  full: string;
}

export interface DDragonChampionData {
  id: string;
  key: string;
  name: string;
  tags: string[];
  image: DDragonChampionImage;
  /** 0–10 공격·방어·마법·난이도 — 조합(AP/AD 편중) 판단에 쓴다 */
  info: { attack: number; defense: number; magic: number; difficulty: number };
}

export interface DDragonChampionResponse {
  data: Record<string, DDragonChampionData>;
}

export type Position = 'TOP' | 'JUNGLE' | 'MIDDLE' | 'BOTTOM' | 'UTILITY';

export const POSITION_LABEL: Record<Position | 'ALL', string> = {
  ALL: '전체',
  TOP: '탑',
  JUNGLE: '정글',
  MIDDLE: '미드',
  BOTTOM: '원딜',
  UTILITY: '서폿',
};

export const POSITIONS: Position[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'];

export interface Champion {
  id: string;
  key: string;
  name: string;
  tags: string[];
  imageUrl: string;
  positions: Position[];
  /** DDragon info 중 조합 판단에 쓰는 값 (0–10) */
  info: { attack: number; magic: number };
}

// opponentChampionId → counterChampionIds (최대 3개)
export type CounterMap = Record<string, string[]>;

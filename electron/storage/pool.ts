import { app } from 'electron';
import path from 'node:path';
import { z } from 'zod';
import type { PoolFile } from '../api-types';
import type { Position } from '../lcu/types';
import { readJsonFile, writeJsonFile } from './json-file';

const POSITIONS: readonly Position[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'];
const isChampionKey = (v: unknown): v is string => typeof v === 'string' && /^\d+$/.test(v);

const poolSchema = z.object({
  pinned: z.record(z.string(), z.array(z.unknown()).catch([])).catch({}),
  excluded: z.array(z.unknown()).catch([]),
});

export function getPoolPath(): string {
  return path.join(app.getPath('userData'), 'data', 'pool.json');
}

/** 어떤 값이 와도 throw 하지 않는다. 모르는 포지션·챔피언 키가 아닌 값·중복은 버린다 */
export function parsePool(raw: unknown): PoolFile {
  const r = poolSchema.safeParse(raw);
  const data = r.success ? r.data : { pinned: {}, excluded: [] };
  const pinned: PoolFile['pinned'] = {};
  for (const pos of POSITIONS) {
    const keys = [...new Set((data.pinned[pos] ?? []).filter(isChampionKey))];
    if (keys.length > 0) pinned[pos] = keys;
  }
  return { version: 1, pinned, excluded: [...new Set(data.excluded.filter(isChampionKey))] };
}

export function readPool(): PoolFile {
  return parsePool(readJsonFile(getPoolPath()) ?? {});
}

export function writePool(raw: unknown): PoolFile {
  const next = parsePool(raw);
  writeJsonFile(getPoolPath(), next);
  return next;
}

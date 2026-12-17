import fs from 'node:fs';
import path from 'node:path';

/**
 * 앱 데이터 파일 공용 읽기·쓰기. 읽기는 절대 throw 하지 않고(시작 경로에서 불린다),
 * JSON 이 깨진 파일은 덮어쓰기 전에 <이름>.corrupt-<시각>.json 으로 보존한다 —
 * 사용자가 손으로 정한 값(고정 챔프 등)이 조용히 사라지지 않게.
 */
export function readJsonFile(file: string): unknown {
  if (!fs.existsSync(file)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (err) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const kept = file.replace(/\.json$/, `.corrupt-${stamp}.json`);
    try {
      fs.renameSync(file, kept);
      console.error(`[storage] 읽기 실패, 원본을 보존했습니다: ${kept}`, err);
    } catch (renameErr) {
      console.error('[storage] 손상 파일 보존 실패', renameErr);
    }
    return undefined;
  }
}

/** 임시 파일에 쓰고 rename 으로 교체 — 쓰다 만 파일이 남지 않게 한다 */
export function writeJsonFile(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
  fs.renameSync(tmp, file);
}

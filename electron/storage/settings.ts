import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { AppSettings } from '../api-types';

/**
 * 항목마다 .catch 로 기본값을 둔다 — 한 항목이 깨져도 나머지 설정은 살아남고,
 * 나중 버전에서 항목이 늘어도 옛 파일을 그대로 읽는다.
 */
const settingsSchema = z.object({
  autoShow: z.boolean().catch(true),
  alwaysOnTop: z.boolean().catch(true),
  // 기본은 지금처럼 자유 배치. 켜면 챔프 선택 중에만 화면 오른쪽 끝 320px 로 붙는다
  dockRight: z.boolean().catch(false),
});

export function getSettingsPath(): string {
  return path.join(app.getPath('userData'), 'data', 'settings.json');
}

/** 어떤 값이 와도 throw 하지 않는다 — 시작 경로에서 불리므로 여기서 죽으면 창이 안 뜬다 */
export function parseSettings(raw: unknown): AppSettings {
  const result = settingsSchema.safeParse(raw);
  return result.success ? result.data : settingsSchema.parse({});
}

export function readSettings(): AppSettings {
  try {
    const file = getSettingsPath();
    if (fs.existsSync(file)) return parseSettings(JSON.parse(fs.readFileSync(file, 'utf-8')));
  } catch (err) {
    console.error('[settings] 읽기 실패, 기본값을 씁니다', err);
  }
  return parseSettings({});
}

/** 렌더러가 보낸 값은 일부만 와도 되고, 모르는 키·틀린 타입은 버린다(현재 값 유지) */
export function writeSettings(current: AppSettings, patch: unknown): AppSettings {
  const valid = Object.entries(typeof patch === 'object' && patch !== null ? patch : {}).filter(
    ([key, value]) =>
      Object.hasOwn(current, key) && typeof value === typeof current[key as keyof AppSettings],
  );
  const next = parseSettings({ ...current, ...Object.fromEntries(valid) });
  const file = getSettingsPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf-8');
  fs.renameSync(tmp, file);
  return next;
}

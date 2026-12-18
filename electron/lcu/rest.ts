import fs from 'node:fs';
import https from 'node:https';
import type { LcuCredentials } from './types';

/** 락파일 형식: name:pid:port:password:protocol */
export function readCredentials(lockfilePath: string): LcuCredentials {
  const parts = fs.readFileSync(lockfilePath, 'utf-8').trim().split(':');
  const port = parseInt(parts[2], 10);
  if (!Number.isInteger(port) || !parts[3]) throw new Error('락파일 형식이 예상과 다릅니다');
  return { port, password: parts[3], protocol: parts[4] === 'http' ? 'http' : 'https' };
}

export function authHeader(password: string): string {
  return `Basic ${Buffer.from(`riot:${password}`).toString('base64')}`;
}

export type LcuGetResult =
  | { ok: true; status: number; body: unknown }
  | { ok: false; error: string };

/** LCU REST GET. 실패해도 throw 하지 않고 결과로 돌려준다 — 호출한 기능만 꺼지게 */
export function lcuGet(
  credentials: LcuCredentials,
  path: string,
  timeoutMs = 5_000,
): Promise<LcuGetResult> {
  return new Promise((resolve) => {
    const req = https.get(
      {
        host: '127.0.0.1',
        port: credentials.port,
        path,
        headers: { Authorization: authHeader(credentials.password), Accept: 'application/json' },
        rejectUnauthorized: false, // LCU 자체 서명 인증서
        timeout: timeoutMs,
      },
      (res) => {
        let text = '';
        res.setEncoding('utf-8');
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => {
          try {
            resolve({
              ok: true,
              status: res.statusCode ?? 0,
              body: text ? JSON.parse(text) : null,
            });
          } catch {
            resolve({ ok: false, error: `JSON 이 아닌 응답 (HTTP ${res.statusCode})` });
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('시간 초과')));
    req.on('error', (err) => resolve({ ok: false, error: err.message }));
  });
}

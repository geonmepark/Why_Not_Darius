'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { useIsElectron } from '@/hooks/useIsElectron';
import type { AppSettings } from '../../../../electron/api-types';

const OPTIONS: { key: keyof AppSettings; label: string; description: string }[] = [
  {
    key: 'autoShow',
    label: '챔프 선택 시 창 자동 표시',
    description:
      '트레이에 숨어 있어도 떠요. 롤 클라이언트의 입력 포커스는 뺏지 않고, 선택이 끝나면 다시 숨어요.',
  },
  {
    key: 'alwaysOnTop',
    label: '챔프 선택 중 항상 위',
    description: '클라이언트 뒤로 가려지지 않게 해요. 선택이 끝나면 원래대로 돌아가요.',
  },
  {
    key: 'dockRight',
    label: '챔프 선택 중 화면 오른쪽 끝에 붙이기',
    description:
      '320px 폭으로 오른쪽 끝에 붙였다가, 선택이 끝나면 원래 위치·크기로 돌아가요. 끄면 지금처럼 원하는 곳에 둘 수 있어요.',
  },
];

export function AppSettingsPanel() {
  const isElectron = useIsElectron();
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    if (!isElectron) return;
    window
      .electronApi!.getSettings()
      .then(setSettings, () => toast.error('설정을 불러오지 못했어요'));
  }, [isElectron]);

  if (!isElectron) {
    return (
      <p className="text-sm text-zinc-400">창 동작 설정은 데스크톱 앱에서만 바꿀 수 있어요.</p>
    );
  }
  if (!settings) return null;

  const toggle = async (key: keyof AppSettings, value: boolean) => {
    const previous = settings;
    setSettings({ ...settings, [key]: value }); // 즉시 반영, 실패하면 되돌린다
    try {
      setSettings(await window.electronApi!.setSettings({ [key]: value }));
    } catch {
      setSettings(previous);
      toast.error('설정을 저장하지 못했어요');
    }
  };

  return (
    <div className="flex flex-col">
      {OPTIONS.map((o) => (
        <label
          key={o.key}
          className="flex cursor-pointer items-center justify-between gap-4 border-b border-zinc-800 py-4"
        >
          <div>
            <p className="text-sm font-medium text-zinc-100">{o.label}</p>
            <p className="text-xs text-zinc-400">{o.description}</p>
          </div>
          <Switch checked={settings[o.key]} onCheckedChange={(v) => void toggle(o.key, v)} />
        </label>
      ))}
      <p className="pt-3 text-xs text-zinc-500">바꾼 설정은 다음 챔프 선택부터 적용돼요.</p>

      <div className="mt-6 flex items-center justify-between gap-4 rounded-lg border border-zinc-800 p-4">
        <div>
          <p className="text-sm font-medium text-zinc-100">진단 파일</p>
          <p className="text-xs text-zinc-400">
            롤 업데이트로 일부 정보를 못 읽었을 때 남는 파일이에요. 문의할 때 함께 보내 주세요.
            소환사 정보는 지워져 있어요.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void window.electronApi!.revealDiagnostics()}
        >
          폴더 열기
        </Button>
      </div>
    </div>
  );
}

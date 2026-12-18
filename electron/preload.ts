import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  AutoUpdateStatus,
  CountersFile,
  CountersIoResult,
  DraftState,
  ElectronApi,
  LcuSnapshot,
  LcuStatusEvent,
  PlayerData,
  PoolFile,
} from './api-types';

contextBridge.exposeInMainWorld('electronApi', {
  onLcuStatus: (cb: (event: LcuStatusEvent) => void) => {
    const listener = (_: Electron.IpcRendererEvent, event: LcuStatusEvent) => cb(event);
    ipcRenderer.on('lcu:status', listener);
    return () => ipcRenderer.removeListener('lcu:status', listener);
  },

  onLcuDraft: (cb: (draft: DraftState | null) => void) => {
    const listener = (_: Electron.IpcRendererEvent, draft: DraftState | null) => cb(draft);
    ipcRenderer.on('lcu:draft', listener);
    return () => ipcRenderer.removeListener('lcu:draft', listener);
  },

  getSnapshot: (): Promise<LcuSnapshot> => ipcRenderer.invoke('lcu:get-snapshot'),

  readCounters: (): Promise<CountersFile> => ipcRenderer.invoke('counters:read'),
  writeCounters: (data: CountersFile): Promise<{ ok: boolean; message?: string }> =>
    ipcRenderer.invoke('counters:write', data),
  exportCounters: (data: CountersFile): Promise<CountersIoResult> =>
    ipcRenderer.invoke('counters:export', data),
  importCounters: (): Promise<CountersIoResult> => ipcRenderer.invoke('counters:import'),
  revealCountersFile: (): Promise<void> => ipcRenderer.invoke('counters:reveal'),
  getCountersPath: (): Promise<string> => ipcRenderer.invoke('counters:path'),

  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version'),
  getAutoUpdateStatus: (): Promise<AutoUpdateStatus> => ipcRenderer.invoke('app:get-update-status'),
  onAutoUpdateStatus: (cb: (status: AutoUpdateStatus) => void) => {
    const listener = (_: Electron.IpcRendererEvent, status: AutoUpdateStatus) => cb(status);
    ipcRenderer.on('app:update-status', listener);
    return () => ipcRenderer.removeListener('app:update-status', listener);
  },

  getPlayerData: (): Promise<PlayerData> => ipcRenderer.invoke('player:get'),
  onPlayerData: (cb: (data: PlayerData) => void) => {
    const listener = (_: Electron.IpcRendererEvent, data: PlayerData) => cb(data);
    ipcRenderer.on('player:data', listener);
    return () => ipcRenderer.removeListener('player:data', listener);
  },
  getPool: (): Promise<PoolFile> => ipcRenderer.invoke('pool:get'),
  setPool: (pool: PoolFile): Promise<PoolFile> => ipcRenderer.invoke('pool:set', pool),

  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  setSettings: (patch: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:set', patch),
  revealDiagnostics: (): Promise<void> => ipcRenderer.invoke('diagnostics:reveal'),
} satisfies ElectronApi);

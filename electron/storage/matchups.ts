import { app } from 'electron';
import path from 'node:path';
import type { MatchupsFile } from '../api-types';
import { parseMatchups } from '../lcu/matchups';
import { readJsonFile, writeJsonFile } from './json-file';

export function getMatchupsPath(): string {
  return path.join(app.getPath('userData'), 'data', 'matchups.json');
}

export function readMatchups(): MatchupsFile {
  return parseMatchups(readJsonFile(getMatchupsPath()));
}

export function writeMatchups(file: MatchupsFile): void {
  writeJsonFile(getMatchupsPath(), file);
}

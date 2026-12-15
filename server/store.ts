import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AppState } from '../src/shared/types.ts';
import {
  createSeedState,
  DEFAULT_EMISSIONS_CONFIG,
  DEFAULT_SANITATION_COMPANIES,
  STREET_DEFAULT_COORDS,
} from '../src/shared/seed.ts';

let activeSessionsDir = path.resolve(process.cwd(), '.data', 'sessions');
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function ensureDir(): string {
  try {
    if (!fs.existsSync(activeSessionsDir)) {
      fs.mkdirSync(activeSessionsDir, { recursive: true });
    }
    return activeSessionsDir;
  } catch {
    activeSessionsDir = path.resolve(os.tmpdir(), 'olibket-sessions');
    if (!fs.existsSync(activeSessionsDir)) {
      fs.mkdirSync(activeSessionsDir, { recursive: true });
    }
    return activeSessionsDir;
  }
}

export function isValidSessionId(value: unknown): value is string {
  return typeof value === 'string' && UUID_V4_RE.test(value);
}

export function generateSessionId(): string {
  return crypto.randomUUID();
}

function resolveSessionPath(sessionId: string): string {
  if (!isValidSessionId(sessionId)) {
    throw new Error('Sessiya identifikatori noto‘g‘ri.');
  }
  const baseDir = ensureDir();
  const resolved = path.resolve(baseDir, `${sessionId}.json`);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Fayl yo‘li ruxsat etilgan doiradan tashqarida.');
  }
  return resolved;
}

/**
 * Safely hydrates legacy session JSON files so existing saved sessions seamlessly
 * receive newly introduced intelligence fields without losing user progress.
 */
function hydrateLegacyState(parsed: AppState): AppState {
  const companies =
    Array.isArray(parsed.sanitationCompanies) && parsed.sanitationCompanies.length > 0
      ? parsed.sanitationCompanies
      : DEFAULT_SANITATION_COMPANIES.map((c) => ({ ...c }));

  const emissionsConfig = {
    ...DEFAULT_EMISSIONS_CONFIG,
    ...(parsed.emissionsConfig ?? {}),
  };

  const mahallas = (parsed.mahallas ?? []).map((m, idx) => ({
    ...m,
    sanitationCompanyId:
      m.sanitationCompanyId ||
      (m.id === 'mah-yunusobod-4' ? 'cmp-yunusobod-eko' : 'cmp-chilonzor-maxsus'),
    centerLat: typeof m.centerLat === 'number' ? m.centerLat : idx === 0 ? 41.2814 : 41.3632,
    centerLng: typeof m.centerLng === 'number' ? m.centerLng : idx === 0 ? 69.2138 : 69.2952,
    coordinateSource: m.coordinateSource || ('SINTETIK_DEMO' as const),
  }));

  const streets = (parsed.streets ?? []).map((s, idx) => ({
    ...s,
    collectionFrequencyPerWeek:
      typeof s.collectionFrequencyPerWeek === 'number' ? s.collectionFrequencyPerWeek : 3,
    coordinates:
      Array.isArray(s.coordinates) && s.coordinates.length >= 2
        ? s.coordinates
        : STREET_DEFAULT_COORDS[s.id] ?? [
            [41.30 + idx * 0.01, 69.24 + idx * 0.01],
            [41.304 + idx * 0.01, 69.25 + idx * 0.01],
          ],
    coordinateSource: s.coordinateSource || ('SINTETIK_DEMO' as const),
  }));

  const streetCoordMap = new Map(streets.map((s) => [s.id, s.coordinates]));

  const households = (parsed.households ?? []).map((h, idx) => {
    const coords = streetCoordMap.get(h.streetId) ?? [[41.3111, 69.2797]];
    return {
      ...h,
      residentCount: typeof h.residentCount === 'number' ? h.residentCount : 3 + ((idx * 3) % 5),
      lat: typeof h.lat === 'number' ? h.lat : coords[0][0],
      lng: typeof h.lng === 'number' ? h.lng : coords[0][1],
      coordinateSource: h.coordinateSource || ('SINTETIK_DEMO' as const),
    };
  });

  const vehicles = (parsed.vehicles ?? []).map((v) => ({
    ...v,
    sanitationCompanyId:
      v.sanitationCompanyId ||
      (v.id === 'veh-backup-3200' ? 'cmp-yunusobod-eko' : 'cmp-chilonzor-maxsus'),
  }));

  return {
    ...parsed,
    sanitationCompanies: companies,
    emissionsConfig,
    mahallas,
    streets,
    households,
    vehicles,
    urgentQueue: Array.isArray(parsed.urgentQueue) ? parsed.urgentQueue : [],
    copilotHistory: Array.isArray(parsed.copilotHistory) ? parsed.copilotHistory : [],
  };
}

export function loadOrCreateSession(sessionId: string): AppState {
  ensureDir();
  const filePath = resolveSessionPath(sessionId);

  if (fs.existsSync(filePath)) {
    try {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(raw) as AppState;
      if (parsed && parsed.sessionId === sessionId && Array.isArray(parsed.households)) {
        return hydrateLegacyState(parsed);
      }
    } catch {
      // Corrupted session file falls back cleanly to a fresh seeded dataset
    }
  }

  const seeded = createSeedState(sessionId);
  saveSession(seeded);
  return seeded;
}

export function saveSession(state: AppState): AppState {
  ensureDir();
  const updated: AppState = {
    ...state,
    updatedAt: new Date().toISOString(),
  };
  const filePath = resolveSessionPath(updated.sessionId);
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(updated, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
  return updated;
}

export function resetSession(sessionId: string): AppState {
  const fresh = createSeedState(sessionId);
  return saveSession(fresh);
}

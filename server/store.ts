import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AppState, TerritoryId } from '../src/shared/types.ts';
import {
  createSeedState,
  createSeedStateForTerritory,
  DEFAULT_DISPOSAL_FACILITIES,
  DEFAULT_EMISSIONS_CONFIG,
  DEFAULT_SANITATION_COMPANIES,
  STREET_DEFAULT_COORDS,
} from '../src/shared/seed.ts';
import {
  DEFAULT_LEGAL_COMPLIANCE_CONFIG,
  regenerateRecurringObligations,
} from '../src/shared/compliance.ts';
import { generateHouseholdQrToken } from '../src/shared/enterprise.ts';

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
 * receive newly introduced OlibKet 3.0 fields without losing user progress.
 */
function hydrateLegacyState(parsed: AppState): AppState {
  const companies =
    Array.isArray(parsed.sanitationCompanies) && parsed.sanitationCompanies.length > 0
      ? parsed.sanitationCompanies.map((c) => ({
          ...c,
          subscriptionPlan: c.subscriptionPlan ?? 'Standart',
          monthlySaasFeeUzs: c.monthlySaasFeeUzs ?? 6500000,
          commercialFeePerSpecialOrderPercent: c.commercialFeePerSpecialOrderPercent ?? 8,
          active: c.active ?? true,
        }))
      : DEFAULT_SANITATION_COMPANIES.map((c) => ({ ...c }));

  const emissionsConfig = {
    ...DEFAULT_EMISSIONS_CONFIG,
    ...(parsed.emissionsConfig ?? {}),
  };

  const legalComplianceConfig = {
    ...DEFAULT_LEGAL_COMPLIANCE_CONFIG,
    ...(parsed.legalComplianceConfig ?? {}),
    maxDaysByCategory: {
      ...DEFAULT_LEGAL_COMPLIANCE_CONFIG.maxDaysByCategory,
      ...(parsed.legalComplianceConfig?.maxDaysByCategory ?? {}),
    },
  };

  const mahallas = (parsed.mahallas ?? []).map((m, idx) => ({
    ...m,
    sanitationCompanyId:
      m.sanitationCompanyId ||
      (m.id === 'mah-yunusobod-4' ? 'cmp-yunusobod-eko' : 'cmp-chilonzor-maxsus'),
    defaultServiceCategory: m.defaultServiceCategory ?? ('shahar_xonadon' as const),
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
      qrToken: h.qrToken || generateHouseholdQrToken(h.code, h.id),
      serviceCategory: h.serviceCategory || ('shahar_xonadon' as const),
      residentCount: typeof h.residentCount === 'number' ? h.residentCount : 3 + ((idx * 3) % 5),
      lat: typeof h.lat === 'number' ? h.lat : coords[0][0],
      lng: typeof h.lng === 'number' ? h.lng : coords[0][1],
      coordinateSource: h.coordinateSource || ('SINTETIK_DEMO' as const),
    };
  });

  const defaultInsp = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const defaultLastInsp = new Date(Date.now() - 120 * 24 * 3600 * 1000).toISOString().slice(0, 10);

  const vehicles = (parsed.vehicles ?? []).map((v) => ({
    ...v,
    sanitationCompanyId:
      v.sanitationCompanyId ||
      (v.id === 'veh-backup-3200' ? 'cmp-yunusobod-eko' : 'cmp-chilonzor-maxsus'),
    mileageKm: typeof v.mileageKm === 'number' ? v.mileageKm : 42000,
    workingHours: typeof v.workingHours === 'number' ? v.workingHours : 1400,
    lastInspectionDate: v.lastInspectionDate || defaultLastInsp,
    nextInspectionDueDate: v.nextInspectionDueDate || defaultInsp,
    nextServiceMileageKm: typeof v.nextServiceMileageKm === 'number' ? v.nextServiceMileageKm : 45000,
    maintenanceIntervalKm: typeof v.maintenanceIntervalKm === 'number' ? v.maintenanceIntervalKm : 10000,
    maintenanceIntervalHours:
      typeof v.maintenanceIntervalHours === 'number' ? v.maintenanceIntervalHours : 250,
    lastServiceWorkingHours:
      typeof v.lastServiceWorkingHours === 'number' ? v.lastServiceWorkingHours : 1200,
  }));

  const hydrated: AppState = {
    ...parsed,
    territoryId: parsed.territoryId === 'jizzax' ? 'jizzax' : 'toshkent',
    legalComplianceConfig,
    sanitationCompanies: companies,
    enterpriseStaff: Array.isArray(parsed.enterpriseStaff) ? parsed.enterpriseStaff : [],
    emissionsConfig,
    mahallas,
    streets,
    households,
    vehicles,
    maintenanceRecords: Array.isArray(parsed.maintenanceRecords) ? parsed.maintenanceRecords : [],
    driverTelemetry:
      parsed.driverTelemetry && typeof parsed.driverTelemetry === 'object'
        ? parsed.driverTelemetry
        : {},
    disposalFacilities:
      Array.isArray(parsed.disposalFacilities) && parsed.disposalFacilities.length > 0
        ? parsed.disposalFacilities
        : DEFAULT_DISPOSAL_FACILITIES.map((f) => ({ ...f })),
    weighbridgeTickets: Array.isArray(parsed.weighbridgeTickets) ? parsed.weighbridgeTickets : [],
    disputes: Array.isArray(parsed.disputes) ? parsed.disputes : [],
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    pilotInterviews: Array.isArray(parsed.pilotInterviews) ? parsed.pilotInterviews : [],
    urgentQueue: Array.isArray(parsed.urgentQueue) ? parsed.urgentQueue : [],
    copilotHistory: Array.isArray(parsed.copilotHistory) ? parsed.copilotHistory : [],
    processedIdempotencyKeys:
      parsed.processedIdempotencyKeys && typeof parsed.processedIdempotencyKeys === 'object'
        ? parsed.processedIdempotencyKeys
        : {},
    govSyncAudit: Array.isArray(parsed.govSyncAudit) ? parsed.govSyncAudit : [],
  };

  regenerateRecurringObligations(hydrated);
  return hydrated;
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

export function resetSession(sessionId: string, territory: TerritoryId = 'toshkent'): AppState {
  const fresh = createSeedStateForTerritory(sessionId, territory);
  return saveSession(fresh);
}

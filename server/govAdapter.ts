import type { AppState } from '../src/shared/types.ts';
import { computeLegalComplianceReport } from '../src/shared/compliance.ts';
import { computeWeighbridgeSummary } from '../src/shared/maintenance.ts';

export interface GovIntegrationStatus {
  tozaMakonConfigured: boolean;
  endpointConfigured: boolean;
  tokenConfigured: boolean;
  connectionState: 'SOZLANMAGAN' | 'ULANISHGA_TAYYOR';
  disclosureUz: string;
  documentedAdapters: Array<{
    id: string;
    name: string;
    protocol: string;
    direction: 'Eksport' | 'Import' | 'IkkiTomonlama';
    authMechanism: string;
    payloadSchema: string;
    status: string;
  }>;
}

export function getGovIntegrationStatus(): GovIntegrationStatus {
  const endpoint = process.env.TOZA_MAKON_API_URL?.trim() ?? '';
  const token = process.env.TOZA_MAKON_API_TOKEN?.trim() ?? '';
  const endpointConfigured = Boolean(endpoint && endpoint.startsWith('https://'));
  const tokenConfigured = Boolean(token && token.length >= 12);
  const tozaMakonConfigured = endpointConfigured && tokenConfigured;

  return {
    tozaMakonConfigured,
    endpointConfigured,
    tokenConfigured,
    connectionState: tozaMakonConfigured ? 'ULANISHGA_TAYYOR' : 'SOZLANMAGAN',
    disclosureUz: tozaMakonConfigured
      ? 'Vakolatli davlat tizimi (Toza Makon) adapter sozlamalari aniqlangan. Barcha ma’lumot almashinuvi faqat rasmiy tasdiqlangan shlyuz orqali amalga oshiriladi.'
      : 'Tashqi davlat tizimi (Toza Makon) bilan jonli API integratsiyasi hozircha sozlanmagan (rasmiy shartnoma va vakolatli kalitlar talab etiladi). Hozirgi bosqichda xavfsiz JSON/CSV eksport va tekshirilgan import mexanizmlaridan foydalanishingiz mumkin.',
    documentedAdapters: [
      {
        id: 'adapter-compliance-v1',
        name: 'VMQ 95/648 Qonuniy muddatlar hisoboti adapteri',
        protocol: 'HTTPS REST / JSON (TLS 1.3)',
        direction: 'Eksport',
        authMechanism: 'OAuth 2.0 Client Credentials / mTLS (rasmiy shartnoma asosida)',
        payloadSchema: 'olibket.compliance.v1 (mahalla, xonadon kodi, toifa, oxirgi xizmat, muddat holati — shaxsiy telefonlarsiz)',
        status: tozaMakonConfigured ? 'Ulanishga tayyor' : 'Rasmiy ruxsat kutilmoqda',
      },
      {
        id: 'adapter-weighbridge-v1',
        name: 'Poligon elektron tarozi dalolatnomalari adapteri',
        protocol: 'HTTPS REST / JSON + Imzolangan CSV',
        direction: 'Eksport',
        authMechanism: 'Bearer Token + X-Idempotency-Key',
        payloadSchema: 'olibket.weighbridge.v1 (kvitansiya raqami, poligon litsenziyasi, brutto/tara/netto kg, sana)',
        status: tozaMakonConfigured ? 'Ulanishga tayyor' : 'Rasmiy ruxsat kutilmoqda',
      },
      {
        id: 'adapter-registry-sync-v1',
        name: 'Hududiy mahalla, tarif va poligon reyestri importi',
        protocol: 'JSON Batch Import (Schema-Validated)',
        direction: 'Import',
        authMechanism: 'Administrator roli + X-Requested-With tekshiruvi',
        payloadSchema: 'olibket.registry.import.v1 (poligonlar, rasmiy tariflar)',
        status: 'Lokal xavfsiz import faol',
      },
    ],
  };
}

/**
 * Prevents spreadsheet formula injection (CSV injection) when exporting to CSV.
 */
function csvCell(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildGovExportData(
  state: AppState,
  scope: 'compliance' | 'routes' | 'weighbridge',
  format: 'json' | 'csv'
): { contentType: string; filename: string; body: string; recordCount: number } {
  const dateTag = new Date().toISOString().slice(0, 10);

  if (scope === 'compliance') {
    const report = computeLegalComplianceReport(state);
    // Deliberately strip resident PII (phone numbers) in government summary exports
    const rows = report.allItems.map((i) => ({
      householdCode: i.householdCode,
      mahalla: i.mahallaName,
      street: i.streetName,
      houseNumber: i.houseNumber,
      category: i.serviceCategory,
      legalMaxDays: i.legalMaxDays,
      effectiveIntervalDays: i.effectiveIntervalDays,
      lastCollectedAt: i.lastCollectedAt ?? '',
      effectiveDeadlineIso: i.effectiveDeadlineIso,
      hoursRemaining: i.hoursRemaining,
      status: i.status,
    }));

    if (format === 'csv') {
      const headers = [
        'householdCode',
        'mahalla',
        'street',
        'houseNumber',
        'category',
        'legalMaxDays',
        'effectiveIntervalDays',
        'lastCollectedAt',
        'effectiveDeadlineIso',
        'hoursRemaining',
        'status',
      ];
      const lines = [
        headers.join(','),
        ...rows.map((r) => headers.map((h) => csvCell(r[h as keyof typeof r])).join(',')),
      ];
      return {
        contentType: 'text/csv; charset=utf-8',
        filename: `olibket-vmq95-compliance-${dateTag}.csv`,
        body: lines.join('\n'),
        recordCount: rows.length,
      };
    }

    return {
      contentType: 'application/json; charset=utf-8',
      filename: `olibket-vmq95-compliance-${dateTag}.json`,
      body: JSON.stringify(
        {
          schema: 'olibket.compliance.v1',
          exportedAt: new Date().toISOString(),
          legalBasis: report.config.resolutionReference,
          officialSourceUrl: report.config.officialSourceUrl,
          summary: {
            totalPoints: report.totalPoints,
            compliantCount: report.compliantCount,
            approachingCount: report.approachingCount,
            overdueCount: report.overdueCount,
            compliancePercent: report.compliancePercent,
          },
          records: rows,
        },
        null,
        2
      ),
      recordCount: rows.length,
    };
  }

  if (scope === 'weighbridge') {
    const wb = computeWeighbridgeSummary(state);
    const rows = (state.weighbridgeTickets ?? []).map((t) => ({
      receiptNumber: t.receiptNumber,
      facilityName: t.facilityName,
      vehiclePlate: t.vehiclePlate,
      routeCode: t.routeCode ?? '',
      grossWeightKg: t.grossWeightKg,
      tareWeightKg: t.tareWeightKg,
      netWeightKg: t.netWeightKg,
      operatorName: t.operatorName,
      timestamp: t.timestamp,
      source: t.source,
    }));

    if (format === 'csv') {
      const headers = [
        'receiptNumber',
        'facilityName',
        'vehiclePlate',
        'routeCode',
        'grossWeightKg',
        'tareWeightKg',
        'netWeightKg',
        'operatorName',
        'timestamp',
        'source',
      ];
      const lines = [
        headers.join(','),
        ...rows.map((r) => headers.map((h) => csvCell(r[h as keyof typeof r])).join(',')),
      ];
      return {
        contentType: 'text/csv; charset=utf-8',
        filename: `olibket-weighbridge-${dateTag}.csv`,
        body: lines.join('\n'),
        recordCount: rows.length,
      };
    }

    return {
      contentType: 'application/json; charset=utf-8',
      filename: `olibket-weighbridge-${dateTag}.json`,
      body: JSON.stringify(
        {
          schema: 'olibket.weighbridge.v1',
          exportedAt: new Date().toISOString(),
          summary: wb,
          tickets: rows,
        },
        null,
        2
      ),
      recordCount: rows.length,
    };
  }

  // scope === 'routes'
  const rows = state.routes.map((r) => ({
    code: r.code,
    title: r.title,
    status: r.status,
    stopsCount: r.stops.length,
    totalEstimatedKg: r.totalEstimatedKg,
    totalActualKg: r.totalActualKg,
    estimatedDistanceKm: r.estimatedDistanceKm,
    estimatedFuelL: r.estimatedFuelL,
    unloadEventsCount: r.unloadEvents.length,
    createdAt: r.createdAt,
    completedAt: r.completedAt ?? '',
    source: r.source,
  }));

  if (format === 'csv') {
    const headers = [
      'code',
      'title',
      'status',
      'stopsCount',
      'totalEstimatedKg',
      'totalActualKg',
      'estimatedDistanceKm',
      'estimatedFuelL',
      'unloadEventsCount',
      'createdAt',
      'completedAt',
      'source',
    ];
    const lines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => csvCell(r[h as keyof typeof r])).join(',')),
    ];
    return {
      contentType: 'text/csv; charset=utf-8',
      filename: `olibket-routes-${dateTag}.csv`,
      body: lines.join('\n'),
      recordCount: rows.length,
    };
  }

  return {
    contentType: 'application/json; charset=utf-8',
    filename: `olibket-routes-${dateTag}.json`,
    body: JSON.stringify(
      {
        schema: 'olibket.routes.v1',
        exportedAt: new Date().toISOString(),
        routes: rows,
      },
      null,
      2
    ),
    recordCount: rows.length,
  };
}

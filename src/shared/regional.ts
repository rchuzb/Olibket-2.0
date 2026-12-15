import type { AppState } from './types.ts';
import { computeStreetHeatmapMetrics } from './planner.ts';
import { computeEnvironmentalImpact } from './environment.ts';

export interface SanitationCompanyReport {
  companyId: string;
  companyName: string;
  district: string;
  licenseCode: string;
  slaTargetPercent: number;
  actualCoveragePercent: number;
  slaMet: boolean;
  assignedMahallasCount: number;
  totalHouseholds: number;
  servedHouseholds: number;
  overdueObligationsCount: number;
  urgentQueueCount: number;
  fleetTotal: number;
  fleetOperational: number;
  fleetBroken: number;
  openComplaintsCount: number;
  resolvedComplaintsCount: number;
  actualWasteCollectedKg: number;
  demoWasteCollectedKg: number;
  source: 'HAQIQIY' | 'DEMO';
}

export interface RegionalMonitoringOverview {
  generatedAt: string;
  regionName: string;
  companies: SanitationCompanyReport[];
  districtSummary: {
    totalCompanies: number;
    totalMahallas: number;
    totalStreets: number;
    totalHouseholds: number;
    totalResidents: number;
    averageCoveragePercent: number;
    totalOverdueObligations: number;
    unresolvedUrgentQueueCount: number;
    operationalVehiclesCount: number;
    brokenVehiclesCount: number;
    openComplaintsCount: number;
    resolvedComplaintsCount: number;
    projectedDailyCo2AvoidedKg: number;
    actualWasteCollectedKg: number;
    demoWasteCollectedKg: number;
  };
  mahallaCompliance: Array<{
    mahallaId: string;
    mahallaName: string;
    district: string;
    companyName: string;
    coveragePercent: number;
    slaTargetPercent: number;
    overdueCount: number;
    openComplaintsCount: number;
    statusLabelUz: string;
  }>;
}

/**
 * Aggregates Government & Regional Monitoring KPIs across sanitation companies,
 * districts, mahallas, fleet readiness, overdue obligations, complaints, and environmental impact.
 */
export function computeRegionalOverview(
  state: AppState,
  nowMs = Date.now()
): RegionalMonitoringOverview {
  const heatmap = computeStreetHeatmapMetrics(state, nowMs);
  const env = computeEnvironmentalImpact(state);

  const companies: SanitationCompanyReport[] = state.sanitationCompanies.map((company) => {
    const cMahallas = state.mahallas.filter((m) => m.sanitationCompanyId === company.id);
    const mahallaIds = new Set(cMahallas.map((m) => m.id));
    const cHouseholds = state.households.filter((h) => mahallaIds.has(h.mahallaId));
    const hhIds = new Set(cHouseholds.map((h) => h.id));

    const servedHouseholds = cHouseholds.filter((h) => !h.requiresPickup).length;
    const actualCoveragePercent =
      cHouseholds.length > 0
        ? Number(((servedHouseholds / cHouseholds.length) * 100).toFixed(1))
        : 0;

    const cStreetsHeatmap = heatmap.streets.filter((s) => mahallaIds.has(s.mahallaId));
    const overdueObligationsCount = cStreetsHeatmap.reduce((s, x) => s + x.overdueCount, 0);
    const urgentQueueCount = state.urgentQueue.filter(
      (u) => mahallaIds.has(u.mahallaId) && !u.resolvedRouteId
    ).length;

    const cVehicles = state.vehicles.filter((v) => v.sanitationCompanyId === company.id);
    const fleetOperational = cVehicles.filter(
      (v) => v.status === 'Faol' || v.status === 'Zaxira'
    ).length;
    const fleetBroken = cVehicles.filter(
      (v) => v.status === 'Buzilgan' || v.status === 'Tamirda'
    ).length;

    const cComplaints = state.complaints.filter((c) => hhIds.has(c.householdId));
    const openComplaintsCount = cComplaints.filter((c) => c.status !== 'HalQilindi').length;
    const resolvedComplaintsCount = cComplaints.filter((c) => c.status === 'HalQilindi').length;

    let actualWasteCollectedKg = 0;
    let demoWasteCollectedKg = 0;
    for (const route of state.routes) {
      for (const stop of route.stops) {
        if (!mahallaIds.has(stop.mahallaId) || stop.status !== 'Olindi') continue;
        const w = stop.actualKg ?? stop.estimatedKg;
        if (route.source === 'DEMO') demoWasteCollectedKg += w;
        else actualWasteCollectedKg += w;
      }
    }
    for (const sp of state.specialOrders) {
      if (mahallaIds.has(sp.mahallaId) && (sp.status === 'Yakunlandi' || sp.status === 'Tasdiqlangan')) {
        actualWasteCollectedKg += sp.actualKg ?? sp.estimatedKg;
      }
    }

    return {
      companyId: company.id,
      companyName: company.name,
      district: company.district,
      licenseCode: company.licenseCode,
      slaTargetPercent: company.slaTargetPercent,
      actualCoveragePercent,
      slaMet: actualCoveragePercent >= company.slaTargetPercent && overdueObligationsCount === 0,
      assignedMahallasCount: cMahallas.length,
      totalHouseholds: cHouseholds.length,
      servedHouseholds,
      overdueObligationsCount,
      urgentQueueCount,
      fleetTotal: cVehicles.length,
      fleetOperational,
      fleetBroken,
      openComplaintsCount,
      resolvedComplaintsCount,
      actualWasteCollectedKg,
      demoWasteCollectedKg,
      source: actualWasteCollectedKg > 0 ? 'HAQIQIY' : 'DEMO',
    };
  });

  const mahallaCompliance = heatmap.mahallas.map((mh) => {
    const mahObj = state.mahallas.find((m) => m.id === mh.mahallaId);
    const company = state.sanitationCompanies.find((c) => c.id === mahObj?.sanitationCompanyId);
    const mHouseholds = state.households.filter((h) => h.mahallaId === mh.mahallaId);
    const mServed = mHouseholds.filter((h) => !h.requiresPickup).length;
    const coveragePercent =
      mHouseholds.length > 0 ? Number(((mServed / mHouseholds.length) * 100).toFixed(1)) : 0;

    return {
      mahallaId: mh.mahallaId,
      mahallaName: mh.mahallaName,
      district: mh.district,
      companyName: company?.name ?? mh.sanitationCompanyName,
      coveragePercent,
      slaTargetPercent: company?.slaTargetPercent ?? 95,
      overdueCount: mh.overdueCount,
      openComplaintsCount: mh.openComplaintsCount,
      statusLabelUz: mh.statusLabelUz,
    };
  });

  const totalHouseholds = state.households.length;
  const totalServed = state.households.filter((h) => !h.requiresPickup).length;

  return {
    generatedAt: new Date(nowMs).toISOString(),
    regionName: 'Toshkent shahri — Hududiy sanitariya monitoringi',
    companies,
    districtSummary: {
      totalCompanies: state.sanitationCompanies.length,
      totalMahallas: state.mahallas.length,
      totalStreets: state.streets.length,
      totalHouseholds,
      totalResidents: state.households.reduce((s, h) => s + (h.residentCount || 4), 0),
      averageCoveragePercent:
        totalHouseholds > 0 ? Number(((totalServed / totalHouseholds) * 100).toFixed(1)) : 0,
      totalOverdueObligations: heatmap.streets.reduce((s, x) => s + x.overdueCount, 0),
      unresolvedUrgentQueueCount: state.urgentQueue.filter((u) => !u.resolvedRouteId).length,
      operationalVehiclesCount: state.vehicles.filter(
        (v) => v.status === 'Faol' || v.status === 'Zaxira'
      ).length,
      brokenVehiclesCount: state.vehicles.filter(
        (v) => v.status === 'Buzilgan' || v.status === 'Tamirda'
      ).length,
      openComplaintsCount: state.complaints.filter((c) => c.status !== 'HalQilindi').length,
      resolvedComplaintsCount: state.complaints.filter((c) => c.status === 'HalQilindi').length,
      projectedDailyCo2AvoidedKg: env.projectedDailyCo2AvoidedKg,
      actualWasteCollectedKg: env.wasteCollectedActualKg,
      demoWasteCollectedKg: env.wasteCollectedDemoKg,
    },
    mahallaCompliance,
  };
}

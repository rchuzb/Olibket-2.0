import type { AppState } from './types.ts';

export interface AnalyticsSnapshot {
  completedTripsTotal: number;
  completedTripsActual: number;
  completedTripsDemo: number;
  actualMeasuredWeightKg: number;
  driverReportedWeightKg: number;
  confirmedWeightKg: number;
  weighbridgeActualNetKg: number;
  weighbridgeDemoNetKg: number;
  estimatedActiveWeightKg: number;
  demoBaselineWeightKg: number;
  totalHouseholds: number;
  servedHouseholds: number;
  serviceCoveragePercent: number;
  confirmedResidentCollections: number;
  pendingRequestsCount: number;
  openDisputesCount: number;
  auditLogCount: number;
  activeBusinessContractsCount: number;
  completedSpecialOrdersCount: number;
  totalFuelConsumedL: number;
  actualFuelConsumedL: number;
  estimatedFuelTaxminiyL: number;
  demoFuelConsumedL: number;
  estimatedUnoptimizedFuelL: number;
  estimatedFuelSavedL: number;
  estimatedOperationalSavingsUzs: number;
  mahallaBreakdown: Array<{
    mahallaId: string;
    mahallaName: string;
    totalHouseholds: number;
    servedHouseholds: number;
    coveragePercent: number;
    collectedActualKg: number;
    collectedDemoKg: number;
  }>;
}

const DIESEL_PRICE_UZS_PER_L = 12800;
const BASELINE_UNOPTIMIZED_MULTIPLIER = 1.24; // 24% higher mileage without AI route consolidation

export function computeAnalytics(state: AppState): AnalyticsSnapshot {
  const completedRoutes = state.routes.filter((r) => r.status === 'Yakunlangan');
  const completedActual = completedRoutes.filter((r) => r.source === 'HAQIQIY');
  const completedDemo = completedRoutes.filter((r) => r.source === 'DEMO');

  // Strictly separate driver-reported weight, resident/customer-confirmed weight, weighbridge net weight, and DEMO baseline
  let actualMeasuredWeightKg = 0;
  let driverReportedWeightKg = 0;
  let confirmedWeightKg = 0;
  let demoBaselineWeightKg = 0;
  let estimatedActiveWeightKg = 0;

  const confirmedReqIds = new Set(
    state.requests.filter((r) => r.status === 'Tasdiqlangan').map((r) => r.id)
  );

  for (const route of state.routes) {
    if (route.source === 'DEMO') {
      demoBaselineWeightKg += route.totalActualKg || route.totalEstimatedKg;
    } else {
      for (const stop of route.stops) {
        if (stop.status === 'Olindi') {
          const w = stop.actualKg ?? stop.estimatedKg;
          actualMeasuredWeightKg += w;
          driverReportedWeightKg += w;
          if (stop.requestId && confirmedReqIds.has(stop.requestId)) {
            confirmedWeightKg += w;
          }
        } else if (route.status === 'Tasdiqlangan' || route.status === 'Jarayonda' || route.status === 'Taklif') {
          estimatedActiveWeightKg += stop.estimatedKg;
        }
      }
    }
  }

  for (const sp of state.specialOrders) {
    if (sp.status === 'Yakunlandi' || sp.status === 'Tasdiqlangan') {
      const w = sp.actualKg ?? sp.estimatedKg;
      actualMeasuredWeightKg += w;
      driverReportedWeightKg += w;
      if (sp.status === 'Tasdiqlangan') {
        confirmedWeightKg += w;
      }
    }
  }

  const weighbridgeActualNetKg = (state.weighbridgeTickets ?? [])
    .filter((t) => t.source !== 'DEMO')
    .reduce((sum, t) => sum + t.netWeightKg, 0);
  const weighbridgeDemoNetKg = (state.weighbridgeTickets ?? [])
    .filter((t) => t.source === 'DEMO')
    .reduce((sum, t) => sum + t.netWeightKg, 0);

  // Fuel calculations
  const actualFuelConsumedL = Number(
    state.routes
      .filter((r) => r.source === 'HAQIQIY' && (r.status === 'Yakunlangan' || r.status === 'Jarayonda' || r.status === 'Buzilgan'))
      .reduce((sum, r) => sum + r.estimatedFuelL, 0)
      .toFixed(2)
  );

  const demoFuelConsumedL = Number(
    completedDemo.reduce((sum, r) => sum + r.estimatedFuelL, 0).toFixed(2)
  );

  const totalFuelConsumedL = Number((actualFuelConsumedL + demoFuelConsumedL).toFixed(2));
  const estimatedUnoptimizedFuelL = Number((totalFuelConsumedL * BASELINE_UNOPTIMIZED_MULTIPLIER).toFixed(2));
  const estimatedFuelSavedL = Number(Math.max(0, estimatedUnoptimizedFuelL - totalFuelConsumedL).toFixed(2));

  const dieselPrice = state.emissionsConfig?.dieselPriceUzsPerLiter ?? DIESEL_PRICE_UZS_PER_L;
  const driverHourlyCost = state.emissionsConfig?.driverCostPerHourUzs ?? 45000;
  const maintenancePerKm = state.emissionsConfig?.maintenanceCostPerKmUzs ?? 2400;
  const maishiyVehicles = state.vehicles.filter((v) => v.type === 'Maishiy');
  const avgFuelPer100Km =
    maishiyVehicles.length > 0
      ? maishiyVehicles.reduce((sum, v) => sum + v.fuelConsumptionPer100Km, 0) / maishiyVehicles.length
      : 18.5;
  const avoidedKm = avgFuelPer100Km > 0 ? (estimatedFuelSavedL / avgFuelPer100Km) * 100 : 0;
  // Operational savings aligned with configurable diesel, maintenance, and driver cost parameters
  const estimatedOperationalSavingsUzs = Math.round(
    estimatedFuelSavedL * dieselPrice +
      avoidedKm * maintenancePerKm +
      (avoidedKm / 26) * driverHourlyCost
  );

  const totalHouseholds = state.households.length;
  const servedHouseholds = state.households.filter((h) => !h.requiresPickup).length;
  const serviceCoveragePercent =
    totalHouseholds > 0 ? Number(((servedHouseholds / totalHouseholds) * 100).toFixed(1)) : 0;

  const confirmedResidentCollections = state.requests.filter((r) => r.status === 'Tasdiqlangan').length;
  const pendingRequestsCount = state.requests.filter((r) => r.status === 'Kutilmoqda').length;
  const activeBusinessContractsCount = state.contracts.filter((c) => c.status === 'Faol').length;
  const completedSpecialOrdersCount = state.specialOrders.filter(
    (s) => s.status === 'Yakunlandi' || s.status === 'Tasdiqlangan'
  ).length;

  const mahallaBreakdown = state.mahallas.map((mah) => {
    const mHouseholds = state.households.filter((h) => h.mahallaId === mah.id);
    const mServed = mHouseholds.filter((h) => !h.requiresPickup).length;

    let collectedActualKg = 0;
    let collectedDemoKg = 0;

    for (const route of state.routes) {
      for (const stop of route.stops) {
        if (stop.mahallaId !== mah.id || stop.status !== 'Olindi') continue;
        const w = stop.actualKg ?? stop.estimatedKg;
        if (route.source === 'DEMO') collectedDemoKg += w;
        else collectedActualKg += w;
      }
    }

    for (const sp of state.specialOrders) {
      if (sp.mahallaId === mah.id && (sp.status === 'Yakunlandi' || sp.status === 'Tasdiqlangan')) {
        collectedActualKg += sp.actualKg ?? sp.estimatedKg;
      }
    }

    return {
      mahallaId: mah.id,
      mahallaName: mah.name,
      totalHouseholds: mHouseholds.length,
      servedHouseholds: mServed,
      coveragePercent:
        mHouseholds.length > 0 ? Number(((mServed / mHouseholds.length) * 100).toFixed(1)) : 0,
      collectedActualKg,
      collectedDemoKg,
    };
  });

  const openDisputesCount = (state.disputes ?? []).filter((d) => d.status !== 'HalQilindi').length;
  const auditLogCount = (state.auditLogs ?? []).length;

  return {
    completedTripsTotal: completedRoutes.length,
    completedTripsActual: completedActual.length,
    completedTripsDemo: completedDemo.length,
    actualMeasuredWeightKg,
    driverReportedWeightKg,
    confirmedWeightKg,
    weighbridgeActualNetKg,
    weighbridgeDemoNetKg,
    estimatedActiveWeightKg,
    demoBaselineWeightKg,
    totalHouseholds,
    servedHouseholds,
    serviceCoveragePercent,
    confirmedResidentCollections,
    pendingRequestsCount,
    openDisputesCount,
    auditLogCount,
    activeBusinessContractsCount,
    completedSpecialOrdersCount,
    totalFuelConsumedL,
    actualFuelConsumedL,
    estimatedFuelTaxminiyL: actualFuelConsumedL,
    demoFuelConsumedL,
    estimatedUnoptimizedFuelL,
    estimatedFuelSavedL,
    estimatedOperationalSavingsUzs,
    mahallaBreakdown,
  };
}

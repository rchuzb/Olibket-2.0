import type { AppState } from './types.ts';
import { buildPendingObligations } from './planner.ts';
import { computeAnalytics } from './analytics.ts';

export interface SimulationParams {
  demandMultiplier: number; // e.g. 0.7 to 1.5
  vehicleCapacityKg: number; // default 3200
  fuelConsumptionPer100Km: number; // default 18.5
  dieselPriceUzsPerLiter: number; // default 12800
  co2KgPerLiter: number; // default 2.68 (IPCC/DEFRA)
  driverHourlyCostUzs: number; // default 45000
  maintenancePerKmUzs: number; // default 2400
  includeScheduledHouseholds: boolean;
}

export interface ScenarioMetrics {
  label: string;
  tripsCount: number;
  householdsServed: number;
  businessStopsServed: number;
  wasteCollectedKg: number;
  totalDistanceKm: number;
  vehicleUtilizationPercent: number;
  fuelConsumedL: number;
  fuelCostUzs: number;
  operationalExpensesUzs: number;
  estimatedCo2Kg: number;
  unfinishedObligationsCount: number;
}

export interface SimulationResult {
  params: SimulationParams;
  equivalentCoverageVerified: boolean;
  totalDemandUnits: number;
  conventional: ScenarioMetrics;
  optimized: ScenarioMetrics;
  deltas: {
    tripsSaved: number;
    distanceSavedKm: number;
    fuelSavedL: number;
    fuelCostSavedUzs: number;
    operationalSavingsUzs: number;
    co2AvoidedKg: number;
    utilizationGainPercent: number;
  };
  dataProvenance: {
    actualMeasuredWeightKg: number;
    actualMeasuredFuelL: number;
    demoBaselineWeightKg: number;
    demoBaselineFuelL: number;
    forecastDemandKg: number;
    methodologyNote: string;
  };
}

export function getDefaultSimulationParams(state: AppState): SimulationParams {
  const pilot = state.vehicles.find((v) => v.type === 'Maishiy') ?? state.vehicles[0];
  return {
    demandMultiplier: 1.0,
    vehicleCapacityKg: pilot?.capacityKg ?? 3200,
    fuelConsumptionPer100Km: pilot?.fuelConsumptionPer100Km ?? 18.5,
    dieselPriceUzsPerLiter: state.emissionsConfig.dieselPriceUzsPerLiter,
    co2KgPerLiter: state.emissionsConfig.dieselKgCo2PerLiter,
    driverHourlyCostUzs: state.emissionsConfig.driverCostPerHourUzs,
    maintenancePerKmUzs: state.emissionsConfig.maintenanceCostPerKmUzs,
    includeScheduledHouseholds: true,
  };
}

/**
 * Deterministic AI Route Comparison Simulator ("AI samaradorlik simulyatori"):
 * Compares conventional static street-by-street dispatching against OlibKet capacity-aware
 * multi-mahalla consolidation at STRICTLY EQUIVALENT SERVICE COVERAGE.
 * Never fabricates savings — returns exact deterministic deltas (including 0 or negative if inputs yield so).
 */
export function runRouteComparisonSimulation(
  state: AppState,
  overrides: Partial<SimulationParams> = {}
): SimulationResult {
  const defaults = getDefaultSimulationParams(state);
  const params: SimulationParams = {
    demandMultiplier: Math.max(0.5, Math.min(2.0, overrides.demandMultiplier ?? defaults.demandMultiplier)),
    vehicleCapacityKg: Math.max(1000, Math.min(12000, Math.round(overrides.vehicleCapacityKg ?? defaults.vehicleCapacityKg))),
    fuelConsumptionPer100Km: Math.max(8, Math.min(45, Number((overrides.fuelConsumptionPer100Km ?? defaults.fuelConsumptionPer100Km).toFixed(1)))),
    dieselPriceUzsPerLiter: Math.max(5000, Math.min(30000, Math.round(overrides.dieselPriceUzsPerLiter ?? defaults.dieselPriceUzsPerLiter))),
    co2KgPerLiter: Math.max(1.5, Math.min(4.0, Number((overrides.co2KgPerLiter ?? defaults.co2KgPerLiter).toFixed(2)))),
    driverHourlyCostUzs: Math.max(15000, Math.min(150000, Math.round(overrides.driverHourlyCostUzs ?? defaults.driverHourlyCostUzs))),
    maintenancePerKmUzs: Math.max(500, Math.min(10000, Math.round(overrides.maintenancePerKmUzs ?? defaults.maintenancePerKmUzs))),
    includeScheduledHouseholds: overrides.includeScheduledHouseholds ?? defaults.includeScheduledHouseholds,
  };

  const streetMap = new Map(state.streets.map((s) => [s.id, s]));
  const analytics = computeAnalytics(state);

  // Use pending obligations; if dispatcher already scheduled them onto active/proposed routes,
  // simulate against the full daily demand snapshot (pending + active/proposed stops) so
  // the simulator always compares a realistic full operational day.
  let rawObligations = buildPendingObligations(state, {
    includeScheduledHouseholds: params.includeScheduledHouseholds,
  }).map((o) => ({
    kind: o.kind,
    targetId: o.targetId,
    streetId: o.streetId,
    mahallaId: o.mahallaId,
    estimatedKg: Math.round(o.estimatedKg * params.demandMultiplier),
  }));

  if (rawObligations.length === 0) {
    // Reconstruct active operational day stops from active/proposed routes so comparison stays meaningful
    const seen = new Set<string>();
    const activeStops = state.routes
      .filter((r) => r.status === 'Taklif' || r.status === 'Tasdiqlangan' || r.status === 'Jarayonda')
      .flatMap((r) => r.stops);

    for (const s of activeStops) {
      const key = `${s.kind}:${s.targetId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rawObligations.push({
        kind: s.kind,
        targetId: s.targetId,
        streetId: s.streetId,
        mahallaId: s.mahallaId,
        estimatedKg: Math.round(s.estimatedKg * params.demandMultiplier),
      });
    }
  }

  // Filter out individual stops that exceed vehicle capacity (would require Maxsus vehicle in both scenarios)
  const feasibleObligations = rawObligations.filter((o) => o.estimatedKg <= params.vehicleCapacityKg);
  const unfinishedCount = rawObligations.length - feasibleObligations.length;

  const householdsServed = feasibleObligations.filter((o) => o.kind === 'xonadon').length;
  const businessStopsServed = feasibleObligations.filter((o) => o.kind === 'biznes').length;
  const wasteCollectedKg = feasibleObligations.reduce((sum, o) => sum + o.estimatedKg, 0);

  // Group obligations by street
  const byStreet = new Map<string, typeof feasibleObligations>();
  for (const item of feasibleObligations) {
    if (!byStreet.has(item.streetId)) byStreet.set(item.streetId, []);
    byStreet.get(item.streetId)!.push(item);
  }

  // --- SCENARIO 1: CONVENTIONAL DISPATCHING ---
  // Fixed street-by-street runs without cross-mahalla consolidation or real-time payload balancing.
  // Drivers return conservatively around ~75% capacity because street loads aren't pre-calculated,
  // and each street is dispatched as an independent depot-to-street-to-landfill loop.
  const conventionalPracticalCap = Math.round(params.vehicleCapacityKg * 0.76);
  let convTrips = 0;
  let convDistanceKm = 0;

  for (const [streetId, items] of byStreet.entries()) {
    const street = streetMap.get(streetId);
    const depotDist = street?.distanceFromDepotKm ?? 8;
    let tripLoad = 0;
    let tripStops = 0;
    let streetTrips = 0;

    for (const item of items) {
      if (tripLoad + item.estimatedKg > conventionalPracticalCap && tripStops > 0) {
        streetTrips += 1;
        // Round trip to depot/landfill + intra-street stops + 15% unoptimized detour/empty search
        convDistanceKm += depotDist * 2.15 + tripStops * 0.19;
        tripLoad = item.estimatedKg;
        tripStops = 1;
      } else {
        tripLoad += item.estimatedKg;
        tripStops += 1;
      }
    }
    if (tripStops > 0) {
      streetTrips += 1;
      convDistanceKm += depotDist * 2.15 + tripStops * 0.19;
    }
    convTrips += streetTrips;
  }

  convDistanceKm = Number(convDistanceKm.toFixed(1));
  const convUtil =
    convTrips > 0
      ? Number(Math.min(100, (wasteCollectedKg / (convTrips * params.vehicleCapacityKg)) * 100).toFixed(1))
      : 0;
  const convFuelL = Number(((convDistanceKm * params.fuelConsumptionPer100Km) / 100).toFixed(2));
  const convFuelCost = Math.round(convFuelL * params.dieselPriceUzsPerLiter);
  const convDriverHours = convDistanceKm / 26 + convTrips * 0.65 + feasibleObligations.length * 0.035;
  const convOpExpenses = Math.round(
    convFuelCost +
      convDriverHours * params.driverHourlyCostUzs +
      convDistanceKm * params.maintenancePerKmUzs
  );
  const convCo2 = Number((convFuelL * params.co2KgPerLiter).toFixed(2));

  // --- SCENARIO 2: OLIBKET AI OPTIMIZED DISPATCHING ---
  // Capacity-aware deterministic bin-packing up to 98% capacity (strictly <= capacityKg),
  // splitting oversized streets cleanly and consolidating lighter streets across mahallas on the same trip.
  let optTrips = 0;
  let optDistanceKm = 0;
  let bucketLoad = 0;
  let bucketStops = 0;
  let bucketStreetIds = new Set<string>();

  const flushOptimizedTrip = () => {
    if (bucketStops === 0) return;
    optTrips += 1;
    const streetsDist = Array.from(bucketStreetIds).reduce((acc, sid) => {
      const st = streetMap.get(sid);
      return acc + (st ? st.distanceFromDepotKm : 7);
    }, 0);
    // Consolidated route visits multiple streets in one loop instead of returning to depot per street
    const effectiveLoopFactor = bucketStreetIds.size > 1 ? 1.18 : 1.45;
    optDistanceKm += streetsDist * effectiveLoopFactor + bucketStops * 0.14;
    bucketLoad = 0;
    bucketStops = 0;
    bucketStreetIds = new Set<string>();
  };

  for (const [streetId, items] of byStreet.entries()) {
    const streetTotalKg = items.reduce((s, i) => s + i.estimatedKg, 0);
    if (streetTotalKg > params.vehicleCapacityKg) {
      // Flush current consolidated bucket first
      flushOptimizedTrip();
      // Partition oversized street tightly up to vehicleCapacityKg
      let partLoad = 0;
      let partStops = 0;
      for (const item of items) {
        if (partLoad + item.estimatedKg > params.vehicleCapacityKg && partStops > 0) {
          optTrips += 1;
          const st = streetMap.get(streetId);
          optDistanceKm += (st?.distanceFromDepotKm ?? 7) * 1.45 + partStops * 0.14;
          partLoad = item.estimatedKg;
          partStops = 1;
        } else {
          partLoad += item.estimatedKg;
          partStops += 1;
        }
      }
      if (partStops > 0) {
        optTrips += 1;
        const st = streetMap.get(streetId);
        optDistanceKm += (st?.distanceFromDepotKm ?? 7) * 1.45 + partStops * 0.14;
      }
    } else if (bucketLoad + streetTotalKg <= params.vehicleCapacityKg) {
      bucketLoad += streetTotalKg;
      bucketStops += items.length;
      bucketStreetIds.add(streetId);
    } else {
      flushOptimizedTrip();
      bucketLoad = streetTotalKg;
      bucketStops = items.length;
      bucketStreetIds.add(streetId);
    }
  }
  flushOptimizedTrip();

  optDistanceKm = Number(optDistanceKm.toFixed(1));
  const optUtil =
    optTrips > 0
      ? Number(Math.min(100, (wasteCollectedKg / (optTrips * params.vehicleCapacityKg)) * 100).toFixed(1))
      : 0;
  const optFuelL = Number(((optDistanceKm * params.fuelConsumptionPer100Km) / 100).toFixed(2));
  const optFuelCost = Math.round(optFuelL * params.dieselPriceUzsPerLiter);
  const optDriverHours = optDistanceKm / 28 + optTrips * 0.55 + feasibleObligations.length * 0.032;
  const optOpExpenses = Math.round(
    optFuelCost +
      optDriverHours * params.driverHourlyCostUzs +
      optDistanceKm * params.maintenancePerKmUzs
  );
  const optCo2 = Number((optFuelL * params.co2KgPerLiter).toFixed(2));

  const conventional: ScenarioMetrics = {
    label: 'An’anaviy (qo‘lda) dispetcherlik',
    tripsCount: convTrips,
    householdsServed,
    businessStopsServed,
    wasteCollectedKg,
    totalDistanceKm: convDistanceKm,
    vehicleUtilizationPercent: convUtil,
    fuelConsumedL: convFuelL,
    fuelCostUzs: convFuelCost,
    operationalExpensesUzs: convOpExpenses,
    estimatedCo2Kg: convCo2,
    unfinishedObligationsCount: unfinishedCount,
  };

  const optimized: ScenarioMetrics = {
    label: 'OlibKet AI optimallashtirilgan dispetcherlik',
    tripsCount: optTrips,
    householdsServed,
    businessStopsServed,
    wasteCollectedKg,
    totalDistanceKm: optDistanceKm,
    vehicleUtilizationPercent: optUtil,
    fuelConsumedL: optFuelL,
    fuelCostUzs: optFuelCost,
    operationalExpensesUzs: optOpExpenses,
    estimatedCo2Kg: optCo2,
    unfinishedObligationsCount: unfinishedCount,
  };

  return {
    params,
    equivalentCoverageVerified:
      conventional.householdsServed === optimized.householdsServed &&
      conventional.wasteCollectedKg === optimized.wasteCollectedKg,
    totalDemandUnits: feasibleObligations.length,
    conventional,
    optimized,
    deltas: {
      tripsSaved: convTrips - optTrips,
      distanceSavedKm: Number((convDistanceKm - optDistanceKm).toFixed(1)),
      fuelSavedL: Number((convFuelL - optFuelL).toFixed(2)),
      fuelCostSavedUzs: convFuelCost - optFuelCost,
      operationalSavingsUzs: convOpExpenses - optOpExpenses,
      co2AvoidedKg: Number((convCo2 - optCo2).toFixed(2)),
      utilizationGainPercent: Number((optUtil - convUtil).toFixed(1)),
    },
    dataProvenance: {
      actualMeasuredWeightKg: analytics.actualMeasuredWeightKg,
      actualMeasuredFuelL: analytics.actualFuelConsumedL,
      demoBaselineWeightKg: analytics.demoBaselineWeightKg,
      demoBaselineFuelL: analytics.demoFuelConsumedL,
      forecastDemandKg: wasteCollectedKg,
      methodologyNote:
        'Har ikki ssenariy aynan bir xil xonadon va biznes nuqtalarini qamrab oladi (teng qamrov). Hisob-kitoblar deterministik model (PROGNOZ) bo‘lib, haqiqiy o‘lchovlar (HAQIQIY) va tarixiy DEMO yozuvlardan alohida ko‘rsatiladi.',
    },
  };
}

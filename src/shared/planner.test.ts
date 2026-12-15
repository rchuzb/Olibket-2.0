import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedState } from './seed.ts';
import {
  buildBreakdownRecoveryProposals,
  buildPendingObligations,
  canLoadStopOnVehicle,
  computeStreetHeatmapMetrics,
  generateCapacityAwareRoutes,
  recommendAlternativeVehicles,
} from './planner.ts';
import { computeAnalytics } from './analytics.ts';
import {
  getDefaultSimulationParams,
  runRouteComparisonSimulation,
} from './simulator.ts';
import { computeWasteForecasts } from './forecast.ts';
import { computeEnvironmentalImpact } from './environment.ts';
import { computeRegionalOverview } from './regional.ts';

test('seed dataset creates 2 mahallas, 4 streets, 75 households per street (300 total) and 3 vehicles', () => {
  const state = createSeedState('test-session-1', Date.parse('2026-12-15T08:00:00Z'));
  assert.equal(state.mahallas.length, 2);
  assert.equal(state.streets.length, 4);
  assert.equal(state.households.length, 300);

  for (const street of state.streets) {
    const count = state.households.filter((h) => h.streetId === street.id).length;
    assert.equal(count, 75, `Street ${street.name} must have 75 households`);
  }

  const pilot = state.vehicles.find((v) => v.id === 'veh-pilot-3200');
  assert.ok(pilot);
  assert.equal(pilot.capacityKg, 3200);
  assert.equal(pilot.assignedMahallaIds.length, 2);
  assert.equal(state.vehicles.length, 3);
});

test('street exceeding 3,200 kg capacity splits into multiple feasible trips with unload requirement', () => {
  const state = createSeedState('test-session-2', Date.parse('2026-12-15T08:00:00Z'));
  const plan = generateCapacityAwareRoutes(state, { nowMs: Date.parse('2026-12-15T08:00:00Z') });

  assert.ok(plan.proposedRoutes.length >= 2, 'Should generate at least 2 trips');
  assert.ok(
    plan.splitStreets.some((s) => s.streetName === 'Bunyodkor ko‘chasi' && s.tripCount >= 2),
    'Bunyodkor street must split into multiple trips'
  );

  for (const route of plan.proposedRoutes) {
    const vehicle = state.vehicles.find((v) => v.id === route.vehicleId)!;
    assert.ok(
      route.totalEstimatedKg <= vehicle.capacityKg,
      `Route ${route.code} weight ${route.totalEstimatedKg} exceeds vehicle capacity ${vehicle.capacityKg}`
    );
  }

  const firstSplit = plan.proposedRoutes.find((r) => r.splitGroupId && r.tripSequence === 1);
  assert.ok(firstSplit);
  assert.equal(firstSplit.requiresUnloadBeforeNextTrip, true);
});

test('overload prevention blocks loading when stop exceeds remaining capacity', () => {
  const state = createSeedState('test-session-3');
  const pilot = { ...state.vehicles[0], currentLoadKg: 3150 };
  const checkOver = canLoadStopOnVehicle(pilot, 80);
  assert.equal(checkOver.allowed, false);
  assert.equal(checkOver.remainingCapacityKg, 50);

  const checkOk = canLoadStopOnVehicle(pilot, 50);
  assert.equal(checkOk.allowed, true);
});

test('preserved unfinished obligations keep original deadline and get prioritized first', () => {
  const baseMs = Date.parse('2026-12-15T08:00:00Z');
  const state = createSeedState('test-session-4', baseMs);
  const originalDeadline = '2026-12-15T05:00:00.000Z';

  state.requests.push({
    id: 'req-preserved-1',
    householdId: 'hh-str-bogishamol-050',
    mahallaId: 'mah-yunusobod-4',
    streetId: 'str-bogishamol',
    estimatedKg: 70,
    quantityLabel: '70 kg',
    notes: 'Oldingi reysdan qolgan majburiyat',
    status: 'Kutilmoqda',
    mandatoryDeadline: originalDeadline,
    createdAt: '2026-12-15T04:00:00.000Z',
    preservedFromRouteId: 'rt-broken-99',
    source: 'HAQIQIY',
  });

  const obligations = buildPendingObligations(state, { nowMs: baseMs });
  assert.equal(obligations[0].requestId, 'req-preserved-1');
  assert.equal(obligations[0].mandatoryDeadline, originalDeadline);
});

test('breakdown recommends compatible backup vehicle for remaining load', () => {
  const state = createSeedState('test-session-5');
  state.vehicles[0].status = 'Buzilgan';

  const recs = recommendAlternativeVehicles(state, 'veh-pilot-3200', 1450, ['mah-chilonzor-7']);
  assert.equal(recs.length, 1);
  assert.equal(recs[0].vehicle.id, 'veh-backup-3200');
  assert.equal(recs[0].coversAllRemaining, true);
});

test('analytics separates actual measured weight from DEMO baseline records', () => {
  const state = createSeedState('test-session-6');
  const initial = computeAnalytics(state);
  assert.equal(initial.completedTripsDemo, 2);
  assert.equal(initial.completedTripsActual, 0);
  assert.equal(initial.actualMeasuredWeightKg, 0);
  assert.ok(initial.demoBaselineWeightKg > 0);
  assert.ok(initial.estimatedFuelSavedL > 0);
});

test('route comparison simulator maintains equivalent service coverage and deterministic deltas', () => {
  const baseMs = Date.parse('2026-12-15T08:00:00Z');
  const state = createSeedState('test-session-sim', baseMs);
  const params = getDefaultSimulationParams(state);
  const result = runRouteComparisonSimulation(state, params);

  assert.equal(result.equivalentCoverageVerified, true);
  assert.equal(result.conventional.householdsServed, result.optimized.householdsServed);
  assert.equal(result.conventional.wasteCollectedKg, result.optimized.wasteCollectedKg);
  assert.equal(result.conventional.unfinishedObligationsCount, result.optimized.unfinishedObligationsCount);
  assert.ok(result.optimized.vehicleUtilizationPercent >= result.conventional.vehicleUtilizationPercent);
  assert.equal(
    Number((result.conventional.fuelConsumedL - result.optimized.fuelConsumedL).toFixed(2)),
    result.deltas.fuelSavedL
  );
  assert.equal(
    Number((result.conventional.estimatedCo2Kg - result.optimized.estimatedCo2Kg).toFixed(2)),
    result.deltas.co2AvoidedKg
  );
});

test('predictive waste forecast computes 24h/48h/72h accumulation monotonically with uncertainty', () => {
  const baseMs = Date.parse('2026-12-15T08:00:00Z');
  const state = createSeedState('test-session-fc', baseMs);
  const forecast = computeWasteForecasts(state, {}, baseMs);

  assert.equal(forecast.streets.length, 4);
  for (const st of forecast.streets) {
    assert.ok(st.projected24hKg >= st.currentPendingDemandKg);
    assert.ok(st.projected48hKg >= st.projected24hKg);
    assert.ok(st.projected72hKg >= st.projected48hKg);
    assert.ok(st.uncertaintyPercent >= 8 && st.uncertaintyPercent <= 40);
    assert.equal(st.householdCount, 75);
    assert.ok(st.residentCount >= 225);
  }
});

test('breakdown recovery splits oversized remaining load into multiple Taklif trips and uses Urgent Queue when no backup exists', () => {
  const baseMs = Date.parse('2026-12-15T08:00:00Z');
  const state = createSeedState('test-session-brk', baseMs);
  const plan = generateCapacityAwareRoutes(state, { nowMs: baseMs });
  const bigRoute = plan.proposedRoutes[0];
  assert.ok(bigRoute && bigRoute.stops.length > 5);

  // Simulate backup vehicle already having 2,200 kg loaded so only 1,000 kg available for trip 1
  const backup = state.vehicles.find((v) => v.id === 'veh-backup-3200')!;
  backup.currentLoadKg = 2200;
  state.vehicles[0].status = 'Buzilgan';

  const recovery = buildBreakdownRecoveryProposals(state, bigRoute, undefined, baseMs);
  assert.ok(recovery.proposedRecoveryRoutes.length >= 2, 'Remaining load should split into multiple recovery trips');
  assert.equal(recovery.urgentQueueItems.length, 0);
  for (const r of recovery.proposedRecoveryRoutes) {
    assert.equal(r.status, 'Taklif');
    assert.equal(r.recoveryForRouteId, bigRoute.id);
  }

  // Now mark backup broken too -> must go into Urgent Queue and never vanish
  backup.status = 'Buzilgan';
  const noBackup = buildBreakdownRecoveryProposals(state, bigRoute, undefined, baseMs);
  assert.equal(noBackup.proposedRecoveryRoutes.length, 0);
  assert.equal(noBackup.urgentQueueItems.length, bigRoute.stops.length);
});

test('mahalla heatmap detects overdue streets in purple and tracks synthetic DEMO coordinate source', () => {
  const baseMs = Date.parse('2026-12-15T08:00:00Z');
  const state = createSeedState('test-session-hm', baseMs);
  const { streets } = computeStreetHeatmapMetrics(state, baseMs);

  assert.equal(streets.length, 4);
  const bunyodkor = streets.find((m) => m.streetId === 'str-bunyodkor');
  assert.ok(bunyodkor);
  assert.equal(bunyodkor.statusColor, 'purple', 'Overdue demo items on Bunyodkor should trigger Purple status');
  assert.equal(bunyodkor.coordinateSource, 'SINTETIK_DEMO');
  assert.equal(bunyodkor.householdCount, 75);
});

test('environmental impact and regional overview enforce documented CO2 factor and company aggregation', () => {
  const baseMs = Date.parse('2026-12-15T08:00:00Z');
  const state = createSeedState('test-session-env', baseMs);
  const envImpact = computeEnvironmentalImpact(state);
  const regional = computeRegionalOverview(state, baseMs);

  assert.equal(envImpact.emissionsConfig.dieselKgCo2PerLiter, 2.68);
  assert.ok(envImpact.nonClaimsDisclosure.length > 20);
  assert.equal(regional.companies.length, 2);
  assert.equal(regional.mahallaCompliance.length, 2);
  assert.equal(regional.districtSummary.totalHouseholds, 300);
});

test('buildPendingObligations deduplicates multiple pending requests for the same household', () => {
  const baseMs = Date.parse('2026-12-15T08:00:00Z');
  const state = createSeedState('test-session-dedupe', baseMs);
  const targetHhId = 'hh-str-bogishamol-060';

  state.requests.push(
    {
      id: 'req-dup-late',
      householdId: targetHhId,
      mahallaId: 'mah-yunusobod-4',
      streetId: 'str-bogishamol',
      estimatedKg: 50,
      quantityLabel: '50 kg',
      notes: 'Kechroq so‘rov',
      status: 'Kutilmoqda',
      mandatoryDeadline: '2026-12-15T18:00:00.000Z',
      createdAt: '2026-12-15T08:00:00.000Z',
      source: 'HAQIQIY',
    },
    {
      id: 'req-dup-early',
      householdId: targetHhId,
      mahallaId: 'mah-yunusobod-4',
      streetId: 'str-bogishamol',
      estimatedKg: 65,
      quantityLabel: '65 kg',
      notes: 'Avvalgi muddat',
      status: 'Kutilmoqda',
      mandatoryDeadline: '2026-12-15T10:00:00.000Z',
      createdAt: '2026-12-15T07:00:00.000Z',
      source: 'HAQIQIY',
    }
  );

  const obligations = buildPendingObligations(state, { nowMs: baseMs });
  const matches = obligations.filter((o) => o.kind === 'xonadon' && o.targetId === targetHhId);
  assert.equal(matches.length, 1, 'Household must appear at most once in pending obligations');
  assert.equal(matches[0].requestId, 'req-dup-early', 'Earlier deadline request must take precedence');
});

test('analytics and regional overview keep coverage and special waste weight totals strictly consistent', () => {
  const baseMs = Date.parse('2026-12-15T08:00:00Z');
  const state = createSeedState('test-session-parity', baseMs);

  // Mark one previously confirmed household as requiring pickup again -> served count must drop by 1
  const previouslyServed = state.households.find((h) => !h.requiresPickup)!;
  previouslyServed.lastConfirmedAt = '2026-12-14T10:00:00.000Z';
  const before = computeAnalytics(state);
  previouslyServed.requiresPickup = true;
  const after = computeAnalytics(state);
  assert.equal(after.servedHouseholds, before.servedHouseholds - 1);

  // Add a completed special waste order -> top-level, mahalla breakdown, and regional company totals must all match
  state.specialOrders.push({
    id: 'spc-test-1',
    requesterType: 'Aholi',
    requesterId: previouslyServed.id,
    requesterName: previouslyServed.ownerName,
    address: 'Chilonzor 7-mavze',
    mahallaId: 'mah-chilonzor-7',
    wasteType: 'Qurilish',
    description: 'Ta’mir qoldiqlari',
    estimatedKg: 900,
    actualKg: 950,
    status: 'Tasdiqlangan',
    createdAt: '2026-12-15T07:00:00.000Z',
    source: 'HAQIQIY',
  });

  const analytics = computeAnalytics(state);
  const regional = computeRegionalOverview(state, baseMs);
  const mahallaSum = analytics.mahallaBreakdown.reduce((s, m) => s + m.collectedActualKg, 0);
  const companySum = regional.companies.reduce((s, c) => s + c.actualWasteCollectedKg, 0);

  assert.equal(analytics.actualMeasuredWeightKg, 950);
  assert.equal(mahallaSum, 950);
  assert.equal(companySum, 950);
  assert.equal(regional.districtSummary.actualWasteCollectedKg, 950);
});


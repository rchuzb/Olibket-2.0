import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createJizzakhSeedState, createSeedState, createSeedStateForTerritory } from './seed.ts';
import { canLoadStopOnVehicle, generateCapacityAwareRoutes } from './planner.ts';
import {
  buildDailyDemandSnapshot,
  getDefaultSimulationParams,
  runRouteComparisonSimulation,
} from './simulator.ts';
import { regenerateRecurringObligations } from './compliance.ts';
import { computeAnalytics } from './analytics.ts';
import {
  computeHouseholdOperationalStatus,
  resolveHouseholdQuantityCategory,
} from './householdVolume.ts';
import { getGeminiOperationalStatus, updateGeminiConfig } from '../../server/gemini.ts';

describe('OlibKet Regression Suite — Critical Fixes, Jizzakh & AI Reliability', () => {
  it('1. Simulator daily demand snapshot stays consistent before and after approving a 50+ stop route (fixes 104 -> 46 drop)', () => {
    const state = createSeedState('reg-sim-01');
    const params = getDefaultSimulationParams(state);

    const beforeSnap = buildDailyDemandSnapshot(state, true);
    const beforeSim = runRouteComparisonSimulation(state, params);
    assert.ok(beforeSnap.totalUniquePoints >= 80, 'Initial snapshot should contain full daily demand');

    // Generate capacity-aware routes (first route covers ~50+ stops up to 3,200 kg)
    const plan = generateCapacityAwareRoutes(state, { includeScheduledHouseholds: true });
    assert.ok(plan.proposedRoutes.length >= 2, 'Oversized streets should generate multiple trips');
    const largeRoute = plan.proposedRoutes.find((r) => r.stops.length > 25);
    assert.ok(largeRoute, 'Should produce a route with > 25 stops');

    // Approve the large route and put all proposed routes into state
    largeRoute!.status = 'Tasdiqlangan';
    largeRoute!.approvedAt = new Date().toISOString();
    state.routes = [...plan.proposedRoutes, ...state.routes];

    const afterApproveSnap = buildDailyDemandSnapshot(state, true);
    const afterApproveSim = runRouteComparisonSimulation(state, params);

    assert.equal(
      afterApproveSnap.totalUniquePoints,
      beforeSnap.totalUniquePoints,
      'Approving a route must NEVER reduce total daily demand points'
    );
    assert.equal(
      afterApproveSim.totalDemandUnits,
      beforeSim.totalDemandUnits,
      'Simulator totalDemandUnits must remain unchanged after route approval'
    );
    assert.ok(
      afterApproveSnap.approvedCount >= largeRoute!.stops.length,
      'Approved stops must be accounted for in approvedCount'
    );
    assert.equal(
      afterApproveSim.conventional.householdsServed,
      afterApproveSim.optimized.householdsServed,
      'Conventional and optimized scenarios must serve identical households'
    );
    assert.equal(
      afterApproveSim.conventional.wasteCollectedKg,
      afterApproveSim.optimized.wasteCollectedKg,
      'Conventional and optimized scenarios must collect identical waste weight'
    );
  });

  it('2. Oversized routes (>25 stops) preserve every stop and never exceed 3,200 kg capacity', () => {
    const state = createSeedState('reg-over25-02');
    const plan = generateCapacityAwareRoutes(state, { includeScheduledHouseholds: true });
    const bigRoute = plan.proposedRoutes.find((r) => r.stops.length > 25);
    assert.ok(bigRoute, 'Must have a route with more than 25 stops');
    assert.ok(bigRoute!.stops.length > 25, 'Pilot 3,200 kg route should hold more than 25 stops');
    assert.ok(
      bigRoute!.totalEstimatedKg <= 3200,
      `Route load ${bigRoute!.totalEstimatedKg} kg must not exceed 3,200 kg`
    );

    // Verify 26th+ stops exist and are fully addressable (previously truncated by slice(0, 25))
    const stop26 = bigRoute!.stops[25];
    assert.ok(stop26 && stop26.id && stop26.label, 'Stop #26 must be intact and accessible');
  });

  it('3. Vehicle overloading check blocks loads exceeding remaining capacity', () => {
    const state = createSeedState('reg-cap-03');
    const truck = state.vehicles[0];
    truck.capacityKg = 3200;
    truck.currentLoadKg = 3150;
    const check = canLoadStopOnVehicle(truck, 80);
    assert.equal(check.allowed, false);
    assert.equal(check.remainingCapacityKg, 50);

    const okCheck = canLoadStopOnVehicle(truck, 40);
    assert.equal(okCheck.allowed, true);
  });

  it('4. Recurring obligation regeneration flags due households/contracts without extending deadlines', () => {
    const state = createSeedState('reg-recur-04');
    const hh = state.households[0];
    const pastIso = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
    hh.requiresPickup = false;
    hh.mandatoryDeadline = pastIso;

    const regenerated = regenerateRecurringObligations(state, Date.now());
    assert.ok(regenerated.regeneratedHouseholds >= 1);
    assert.equal(hh.requiresPickup, true);
    assert.ok(
      Date.parse(hh.mandatoryDeadline) <= Date.parse(pastIso),
      'Regeneration must NEVER extend an already overdue mandatory deadline'
    );
  });

  it('5. Jizzakh Pilot Territory seed is synthetic DEMO with oversized street and Toshkent preserved', () => {
    const tashkent = createSeedStateForTerritory('reg-tsh-07', 'toshkent');
    const jizzax = createJizzakhSeedState('reg-jzx-07');

    assert.equal(tashkent.territoryId, 'toshkent');
    assert.equal(tashkent.households.length, 300);

    assert.equal(jizzax.territoryId, 'jizzax');
    assert.equal(jizzax.mahallas.length, 2);
    assert.equal(jizzax.streets.length, 4);
    assert.equal(jizzax.households.length, 180);
    assert.ok(jizzax.vehicles.some((v) => v.type === 'Maxsus'));

    // Verify oversized street in Jizzakh (> 3,200 kg)
    const rashidovHh = jizzax.households.filter((h) => h.streetId === 'str-jzx-sharof');
    const rashidovKg = rashidovHh.reduce((s, h) => s + h.avgWasteKg, 0);
    assert.ok(rashidovKg > 3200, `Jizzakh oversized street (${rashidovKg} kg) must exceed 3,200 kg`);
  });

  it('6. Analytics strictly distinguishes driver-reported vs confirmed vs DEMO weights and tracks disputes/audit', () => {
    const state = createSeedState('reg-prov-08');
    const snap = computeAnalytics(state);
    assert.equal(snap.driverReportedWeightKg, 0);
    assert.equal(snap.confirmedWeightKg, 0);
    assert.ok(snap.demoBaselineWeightKg > 0);
    assert.equal(snap.openDisputesCount, 0);
    assert.ok(snap.auditLogCount >= 1);
  });

  it('7. Gemini AI operational status supports configurable supported models and cache toggling', () => {
    const initial = getGeminiOperationalStatus();
    assert.ok(initial.supportedModels.length >= 2);
    assert.ok(initial.supportedModels.some((m) => m.id === 'gemini-4-hydrogen'));
    assert.ok(initial.supportedModels.some((m) => m.id === 'gemini-3.5-flash-lite'));

    const updated = updateGeminiConfig({
      activeModel: 'gemini-3.5-flash-lite',
      cacheEnabled: false,
    });
    assert.equal(updated.activeModel, 'gemini-3.5-flash-lite');
    assert.equal(updated.cacheEnabled, false);

    // Restore defaults
    updateGeminiConfig({ activeModel: 'gemini-4-hydrogen', cacheEnabled: true });
  });

  it('8. Household quantity categories (Kam/O‘rtacha/Ko‘p) map deterministically and support custom config overrides', () => {
    const kam = resolveHouseholdQuantityCategory('Kam');
    const ort = resolveHouseholdQuantityCategory('Ortacha');
    const kop = resolveHouseholdQuantityCategory('Kop');
    assert.ok(kam.estimatedKg < ort.estimatedKg && ort.estimatedKg < kop.estimatedKg);
    assert.equal(kam.estimatedKg, 25);
    assert.equal(ort.estimatedKg, 55);
    assert.equal(kop.estimatedKg, 95);

    const custom = resolveHouseholdQuantityCategory('Kop', { Kop: 120 });
    assert.equal(custom.estimatedKg, 120);
  });

  it('9. Household operational status only shows Mashina yo‘lda for real Jarayonda routes and never fabricates GPS', () => {
    const state = createSeedState('reg-hh-status-09');
    const hh = state.households[0];
    state.requests = state.requests.filter((r) => r.householdId !== hh.id);
    state.routes = [];

    // Default state: no active request, never says Mashina yo'lda
    const idle = computeHouseholdOperationalStatus(state, hh);
    assert.equal(idle.hasActiveRequest, false);
    assert.equal(idle.activeRoute, null);
    assert.equal(idle.realGps, null);

    // Pending request: shows So'rov qabul qilindi
    state.requests.unshift({
      id: 'req-simple-1',
      householdId: hh.id,
      mahallaId: hh.mahallaId,
      streetId: hh.streetId,
      estimatedKg: 55,
      quantityLabel: 'O‘rtacha (3–4 ta paket)',
      notes: '',
      status: 'Kutilmoqda',
      mandatoryDeadline: new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
      source: 'HAQIQIY',
    });
    const pending = computeHouseholdOperationalStatus(state, hh);
    assert.equal(pending.status, 'SorovQabulQilindi');
    assert.equal(pending.labelUz, 'So‘rov qabul qilindi');

    // Driver completes pickup: shows Tasdiqlashingiz kutilmoqda
    state.requests[0].status = 'YigibOlingan';
    const awaiting = computeHouseholdOperationalStatus(state, hh);
    assert.equal(awaiting.status, 'TasdiqlashKutilmoqda');
    assert.equal(awaiting.needsConfirmation, true);
  });
});

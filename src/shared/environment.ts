import type { AppState, EmissionsConfig } from './types.ts';
import { computeAnalytics } from './analytics.ts';
import { runRouteComparisonSimulation } from './simulator.ts';

export interface EnvironmentalImpactSnapshot {
  emissionsConfig: EmissionsConfig;
  // Measured actuals (HAQIQIY)
  wasteCollectedActualKg: number;
  weighbridgeActualNetKg: number;
  specialWasteActualKg: number;
  specialWasteOrdersCompleted: number;
  specialWasteOrdersConfirmed: number;
  actualFuelConsumedL: number;
  actualCo2EmittedKg: number;
  // Demo historical baseline (DEMO)
  wasteCollectedDemoKg: number;
  demoFuelConsumedL: number;
  // Estimated / Modeled ecological benefits (TAXMINIY / PROGNOZ)
  estimatedFuelSavedActualL: number;
  estimatedCo2AvoidedActualKg: number;
  projectedDailyFuelSavedL: number;
  projectedDailyCo2AvoidedKg: number;
  projectedMonthlyCo2AvoidedKg: number;
  potentiallyAvoidableTripsPerDay: number;
  serviceCoveragePercent: number;
  // Transparency disclosures
  measuredItems: string[];
  estimatedItems: string[];
  nonClaimsDisclosure: string;
}

/**
 * Computes Environmental Impact metrics using configurable documented emissions factors.
 * Explicitly separates measured facts from modeled estimates and never claims unmeasured recycling benefits.
 */
export function computeEnvironmentalImpact(state: AppState): EnvironmentalImpactSnapshot {
  const analytics = computeAnalytics(state);
  const sim = runRouteComparisonSimulation(state);
  const cfg = state.emissionsConfig;

  const specialCompletedOrders = state.specialOrders.filter(
    (o) => o.status === 'Yakunlandi' || o.status === 'Tasdiqlangan'
  );
  const specialWasteActualKg = specialCompletedOrders.reduce(
    (sum, o) => sum + (o.actualKg ?? o.estimatedKg),
    0
  );
  const specialWasteOrdersConfirmed = state.specialOrders.filter(
    (o) => o.status === 'Tasdiqlangan' || Boolean(o.confirmedByCustomerAt)
  ).length;

  const actualCo2EmittedKg = Number(
    (analytics.actualFuelConsumedL * cfg.dieselKgCo2PerLiter).toFixed(2)
  );

  // Estimate fuel saved on completed trips using simulator's actual savings ratio (capped honestly at >= 0)
  const simSavingsRatio =
    sim.conventional.fuelConsumedL > 0
      ? Math.max(0, sim.deltas.fuelSavedL / sim.conventional.fuelConsumedL)
      : 0;
  const totalMeasuredAndDemoFuel = analytics.actualFuelConsumedL + analytics.demoFuelConsumedL;
  const estimatedFuelSavedActualL = Number(
    (
      simSavingsRatio > 0 && simSavingsRatio < 0.9
        ? (totalMeasuredAndDemoFuel / (1 - simSavingsRatio)) - totalMeasuredAndDemoFuel
        : 0
    ).toFixed(2)
  );
  const estimatedCo2AvoidedActualKg = Number(
    (estimatedFuelSavedActualL * cfg.dieselKgCo2PerLiter).toFixed(2)
  );

  const projectedDailyFuelSavedL = Math.max(0, sim.deltas.fuelSavedL);
  const projectedDailyCo2AvoidedKg = Number(
    (projectedDailyFuelSavedL * cfg.dieselKgCo2PerLiter).toFixed(2)
  );
  const projectedMonthlyCo2AvoidedKg = Number((projectedDailyCo2AvoidedKg * 26).toFixed(1));

  return {
    emissionsConfig: cfg,
    wasteCollectedActualKg: analytics.actualMeasuredWeightKg,
    weighbridgeActualNetKg: analytics.weighbridgeActualNetKg,
    specialWasteActualKg,
    specialWasteOrdersCompleted: specialCompletedOrders.length,
    specialWasteOrdersConfirmed,
    actualFuelConsumedL: analytics.actualFuelConsumedL,
    actualCo2EmittedKg,
    wasteCollectedDemoKg: analytics.demoBaselineWeightKg,
    demoFuelConsumedL: analytics.demoFuelConsumedL,
    estimatedFuelSavedActualL,
    estimatedCo2AvoidedActualKg,
    projectedDailyFuelSavedL,
    projectedDailyCo2AvoidedKg,
    projectedMonthlyCo2AvoidedKg,
    potentiallyAvoidableTripsPerDay: Math.max(0, sim.deltas.tripsSaved),
    serviceCoveragePercent: analytics.serviceCoveragePercent,
    measuredItems: [
      `Haydovchi tomonidan tasdiqlangan maishiy va maxsus chiqindi vazni: ${analytics.actualMeasuredWeightKg.toLocaleString('uz-UZ')} kg (HAQIQIY).`,
      `Poligon elektron tarozisida tasdiqlangan netto vazn: ${analytics.weighbridgeActualNetKg.toLocaleString('uz-UZ')} kg (HAQIQIY tarozi kvitansiyalari).`,
      `Maxsus chiqindi (qurilish / yirik gabaritli) yakunlangan hajmi: ${specialWasteActualKg.toLocaleString('uz-UZ')} kg (${specialCompletedOrders.length} ta buyurtma).`,
      `Xizmat qamrovi: ${analytics.servedHouseholds} / ${analytics.totalHouseholds} xonadon (${analytics.serviceCoveragePercent}%).`,
    ],
    estimatedItems: [
      `Dizel CO2 emissiya omili: ${cfg.dieselKgCo2PerLiter} kg CO2 / L (${cfg.factorReference}).`,
      `Kunlik tejalishi kutilayotgan yoqilg‘i: ${projectedDailyFuelSavedL} L va oldi olinadigan CO2: ${projectedDailyCo2AvoidedKg} kg (teng qamrovli AI simulyatsiya asosida).`,
      `Oldini olish mumkin bo‘lgan ortiqcha reyslar: kuniga ${Math.max(0, sim.deltas.tripsSaved)} ta reys.`,
    ],
    nonClaimsDisclosure:
      'Eslatma: OlibKet faqat o‘lchangan yig‘im vazni hamda marshrut optimallashtirishdan kelib chiqadigan yoqilg‘i/CO2 ko‘rsatkichlarini hisoblaydi. O‘lchanmagan qayta ishlash (recycling) yoki saralash foydalari asossiz ravishda da’vo qilinmaydi.',
  };
}

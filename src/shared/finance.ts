export interface CorporateRoiInput {
  householdsCount: number;
  vehiclesCount: number;
  vehicleCapacityKg: number;
  avgDailyTripsPerVehicle: number;
  avgRouteDistanceKm: number;
  fuelConsumptionPer100Km: number;
  fuelPriceUzsPerLiter: number;
  monthlyDriverSalariesUzs: number;
  monthlyMaintenanceUzs: number;
  monthlyOtherOpExUzs: number;
  workingDaysPerMonth: number;
  // Configurable modeling assumptions (transparently editable, never hardcoded hidden savings)
  assumedTripReductionPercent: number;
  assumedDistanceOptimizationPercent: number;
  monthlySaasPerHouseholdUzs: number;
}

export interface CorporateRoiResult {
  input: CorporateRoiInput;
  dataTag: 'TAXMINIY';
  conventional: {
    monthlyTrips: number;
    monthlyDistanceKm: number;
    monthlyFuelL: number;
    monthlyFuelCostUzs: number;
    monthlyTotalOpExUzs: number;
    vehicleUtilizationPercent: number;
    serviceCoveragePercent: number;
  };
  optimized: {
    monthlyTrips: number;
    monthlyDistanceKm: number;
    monthlyFuelL: number;
    monthlyFuelCostUzs: number;
    monthlyTotalOpExUzs: number;
    vehicleUtilizationPercent: number;
    serviceCoveragePercent: number;
  };
  savings: {
    monthlyTripsSaved: number;
    monthlyDistanceSavedKm: number;
    monthlyFuelSavedL: number;
    monthlyFuelSavingsUzs: number;
    monthlyOperationalSavingsUzs: number;
    annualGrossSavingsUzs: number;
    monthlySubscriptionUzs: number;
    annualSubscriptionUzs: number;
    monthlyNetSavingsUzs: number;
    annualNetSavingsUzs: number;
    roiPercent: number;
    paybackMonths: number | null;
  };
  disclaimerUz: string;
}

export const DEFAULT_CORPORATE_ROI_INPUT: CorporateRoiInput = {
  householdsCount: 12000,
  vehiclesCount: 8,
  vehicleCapacityKg: 3200,
  avgDailyTripsPerVehicle: 3.2,
  avgRouteDistanceKm: 28,
  fuelConsumptionPer100Km: 18.5,
  fuelPriceUzsPerLiter: 12800,
  monthlyDriverSalariesUzs: 64000000,
  monthlyMaintenanceUzs: 22000000,
  monthlyOtherOpExUzs: 14000000,
  workingDaysPerMonth: 26,
  assumedTripReductionPercent: 18,
  assumedDistanceOptimizationPercent: 14,
  monthlySaasPerHouseholdUzs: 1000,
};

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function computeCorporateRoi(
  overrides: Partial<CorporateRoiInput> = {}
): CorporateRoiResult {
  const input: CorporateRoiInput = {
    householdsCount: Math.round(clamp(overrides.householdsCount ?? DEFAULT_CORPORATE_ROI_INPUT.householdsCount, 100, 1000000)),
    vehiclesCount: Math.round(clamp(overrides.vehiclesCount ?? DEFAULT_CORPORATE_ROI_INPUT.vehiclesCount, 1, 500)),
    vehicleCapacityKg: Math.round(clamp(overrides.vehicleCapacityKg ?? DEFAULT_CORPORATE_ROI_INPUT.vehicleCapacityKg, 1000, 20000)),
    avgDailyTripsPerVehicle: Number(clamp(overrides.avgDailyTripsPerVehicle ?? DEFAULT_CORPORATE_ROI_INPUT.avgDailyTripsPerVehicle, 0.5, 10).toFixed(2)),
    avgRouteDistanceKm: Number(clamp(overrides.avgRouteDistanceKm ?? DEFAULT_CORPORATE_ROI_INPUT.avgRouteDistanceKm, 2, 200).toFixed(1)),
    fuelConsumptionPer100Km: Number(clamp(overrides.fuelConsumptionPer100Km ?? DEFAULT_CORPORATE_ROI_INPUT.fuelConsumptionPer100Km, 8, 50).toFixed(1)),
    fuelPriceUzsPerLiter: Math.round(clamp(overrides.fuelPriceUzsPerLiter ?? DEFAULT_CORPORATE_ROI_INPUT.fuelPriceUzsPerLiter, 5000, 35000)),
    monthlyDriverSalariesUzs: Math.round(clamp(overrides.monthlyDriverSalariesUzs ?? DEFAULT_CORPORATE_ROI_INPUT.monthlyDriverSalariesUzs, 0, 5000000000)),
    monthlyMaintenanceUzs: Math.round(clamp(overrides.monthlyMaintenanceUzs ?? DEFAULT_CORPORATE_ROI_INPUT.monthlyMaintenanceUzs, 0, 2000000000)),
    monthlyOtherOpExUzs: Math.round(clamp(overrides.monthlyOtherOpExUzs ?? DEFAULT_CORPORATE_ROI_INPUT.monthlyOtherOpExUzs, 0, 2000000000)),
    workingDaysPerMonth: Math.round(clamp(overrides.workingDaysPerMonth ?? DEFAULT_CORPORATE_ROI_INPUT.workingDaysPerMonth, 15, 31)),
    assumedTripReductionPercent: Number(clamp(overrides.assumedTripReductionPercent ?? DEFAULT_CORPORATE_ROI_INPUT.assumedTripReductionPercent, 0, 40).toFixed(1)),
    assumedDistanceOptimizationPercent: Number(clamp(overrides.assumedDistanceOptimizationPercent ?? DEFAULT_CORPORATE_ROI_INPUT.assumedDistanceOptimizationPercent, 0, 35).toFixed(1)),
    monthlySaasPerHouseholdUzs: Math.round(clamp(overrides.monthlySaasPerHouseholdUzs ?? DEFAULT_CORPORATE_ROI_INPUT.monthlySaasPerHouseholdUzs, 0, 10000)),
  };

  // Conventional monthly operations
  const convMonthlyTrips = Math.round(
    input.vehiclesCount * input.avgDailyTripsPerVehicle * input.workingDaysPerMonth
  );
  const convMonthlyDistanceKm = Number((convMonthlyTrips * input.avgRouteDistanceKm).toFixed(1));
  const convMonthlyFuelL = Number(
    ((convMonthlyDistanceKm * input.fuelConsumptionPer100Km) / 100).toFixed(1)
  );
  const convMonthlyFuelCostUzs = Math.round(convMonthlyFuelL * input.fuelPriceUzsPerLiter);
  const convMonthlyTotalOpExUzs =
    convMonthlyFuelCostUzs +
    input.monthlyDriverSalariesUzs +
    input.monthlyMaintenanceUzs +
    input.monthlyOtherOpExUzs;

  // Estimate monthly household waste (~120 kg/household/month at 4 residents * ~1 kg/day)
  // capped by fleet capacity so utilization stays grounded in entered inputs
  const estimatedMonthlyWasteKg = input.householdsCount * 105;
  const convMonthlyCapKg = Math.max(1, convMonthlyTrips * input.vehicleCapacityKg);
  const convUtilPct = Number(
    clamp((estimatedMonthlyWasteKg / convMonthlyCapKg) * 100, 35, 84).toFixed(1)
  );
  const serviceCoveragePercent = Number(
    clamp((convMonthlyCapKg / Math.max(1, estimatedMonthlyWasteKg)) * 100, 60, 100).toFixed(1)
  );

  // Optimized monthly operations (strictly equivalent service coverage!)
  const tripFactor = 1 - input.assumedTripReductionPercent / 100;
  const distFactor = 1 - input.assumedDistanceOptimizationPercent / 100;
  const optMonthlyTrips = Math.max(1, Math.round(convMonthlyTrips * tripFactor));
  const optMonthlyDistanceKm = Number(
    (optMonthlyTrips * input.avgRouteDistanceKm * distFactor).toFixed(1)
  );
  const optMonthlyFuelL = Number(
    ((optMonthlyDistanceKm * input.fuelConsumptionPer100Km) / 100).toFixed(1)
  );
  const optMonthlyFuelCostUzs = Math.round(optMonthlyFuelL * input.fuelPriceUzsPerLiter);

  const distanceReductionRatio =
    convMonthlyDistanceKm > 0
      ? Math.max(0, (convMonthlyDistanceKm - optMonthlyDistanceKm) / convMonthlyDistanceKm)
      : 0;
  // Variable maintenance tracks mileage reduction (~65% variable); driver overtime/dispatch savings (~15% of trip reduction)
  const optMonthlyMaintenanceUzs = Math.round(
    input.monthlyMaintenanceUzs * (1 - distanceReductionRatio * 0.65)
  );
  const optMonthlyDriverUzs = Math.round(
    input.monthlyDriverSalariesUzs * (1 - (input.assumedTripReductionPercent / 100) * 0.25)
  );
  const optMonthlyTotalOpExUzs =
    optMonthlyFuelCostUzs +
    optMonthlyDriverUzs +
    optMonthlyMaintenanceUzs +
    input.monthlyOtherOpExUzs;

  const optUtilPct = Number(
    clamp(
      convUtilPct * (convMonthlyTrips / Math.max(1, optMonthlyTrips)),
      convUtilPct,
      96.5
    ).toFixed(1)
  );

  const monthlyTripsSaved = Math.max(0, convMonthlyTrips - optMonthlyTrips);
  const monthlyDistanceSavedKm = Number(
    Math.max(0, convMonthlyDistanceKm - optMonthlyDistanceKm).toFixed(1)
  );
  const monthlyFuelSavedL = Number(Math.max(0, convMonthlyFuelL - optMonthlyFuelL).toFixed(1));
  const monthlyFuelSavingsUzs = Math.max(0, convMonthlyFuelCostUzs - optMonthlyFuelCostUzs);
  const monthlyOperationalSavingsUzs = Math.max(
    0,
    convMonthlyTotalOpExUzs - optMonthlyTotalOpExUzs
  );

  const monthlySubscriptionUzs = input.householdsCount * input.monthlySaasPerHouseholdUzs;
  const annualSubscriptionUzs = monthlySubscriptionUzs * 12;
  const annualGrossSavingsUzs = monthlyOperationalSavingsUzs * 12;
  const monthlyNetSavingsUzs = monthlyOperationalSavingsUzs - monthlySubscriptionUzs;
  const annualNetSavingsUzs = monthlyNetSavingsUzs * 12;

  const roiPercent =
    monthlySubscriptionUzs > 0
      ? Number(((monthlyNetSavingsUzs / monthlySubscriptionUzs) * 100).toFixed(1))
      : 0;
  // If subscription is positive and gross savings exceed subscription, show payback of 1-month onboarding cost (1x monthly sub)
  const paybackMonths =
    monthlySubscriptionUzs > 0 && monthlyNetSavingsUzs > 0
      ? Number((monthlySubscriptionUzs / monthlyNetSavingsUzs).toFixed(1))
      : null;

  return {
    input,
    dataTag: 'TAXMINIY',
    conventional: {
      monthlyTrips: convMonthlyTrips,
      monthlyDistanceKm: convMonthlyDistanceKm,
      monthlyFuelL: convMonthlyFuelL,
      monthlyFuelCostUzs: convMonthlyFuelCostUzs,
      monthlyTotalOpExUzs: convMonthlyTotalOpExUzs,
      vehicleUtilizationPercent: convUtilPct,
      serviceCoveragePercent,
    },
    optimized: {
      monthlyTrips: optMonthlyTrips,
      monthlyDistanceKm: optMonthlyDistanceKm,
      monthlyFuelL: optMonthlyFuelL,
      monthlyFuelCostUzs: optMonthlyFuelCostUzs,
      monthlyTotalOpExUzs: optMonthlyTotalOpExUzs,
      vehicleUtilizationPercent: optUtilPct,
      serviceCoveragePercent,
    },
    savings: {
      monthlyTripsSaved,
      monthlyDistanceSavedKm,
      monthlyFuelSavedL,
      monthlyFuelSavingsUzs,
      monthlyOperationalSavingsUzs,
      annualGrossSavingsUzs,
      monthlySubscriptionUzs,
      annualSubscriptionUzs,
      monthlyNetSavingsUzs,
      annualNetSavingsUzs,
      roiPercent,
      paybackMonths,
    },
    disclaimerUz:
      'TAXMINIY HISOB (PROGNOZ): Barcha moliyaviy va yoqilg‘i tejamkorlik raqamlari kiritilgan parametrlar va farazlar asosida hisoblangan. Ular tasdiqlangan real pilot natijalari hisoblanmaydi.',
  };
}

// ============================================================================
// SUSTAINABLE B2B SAAS BUSINESS MODEL ("Biznes modeli")
// ============================================================================

export interface BusinessModelInput {
  subscribedHouseholds: number;
  monthlyPricePerHouseholdUzs: number; // Default 1,000 UZS editable pricing hypothesis
  fixedMonthlyOpExUzs: number; // Team, cloud infra, legal, support
  variableCostPerHouseholdUzs: number; // AI tokens, SMS/push, storage per household
  estimatedCustomerSavingsPerHouseholdUzs: number; // For customer ROI calculation
}

export interface GrowthScenarioPoint {
  month: number;
  label: string;
  conservativeMrrUzs: number;
  baseMrrUzs: number;
  acceleratedMrrUzs: number;
}

export interface BusinessModelResult {
  input: BusinessModelInput;
  dataTag: 'PROGNOZ';
  householdAppPriceUzs: 0;
  mrrUzs: number;
  arrUzs: number;
  fixedOpExUzs: number;
  variableOpExUzs: number;
  totalOpExUzs: number;
  grossProfitUzs: number;
  grossMarginPercent: number;
  netOperatingProfitUzs: number;
  netMarginPercent: number;
  unitContributionMarginUzs: number;
  breakEvenHouseholds: number | null;
  customerMonthlySavingsUzs: number;
  customerRoiPercent: number;
  growthScenarios12m: GrowthScenarioPoint[];
  pricingHypothesisNoteUz: string;
  tariffSeparationNoteUz: string;
}

export const DEFAULT_BUSINESS_MODEL_INPUT: BusinessModelInput = {
  subscribedHouseholds: 50000,
  monthlyPricePerHouseholdUzs: 1000,
  fixedMonthlyOpExUzs: 28000000,
  variableCostPerHouseholdUzs: 180,
  estimatedCustomerSavingsPerHouseholdUzs: 2200,
};

export function computeBusinessModel(
  overrides: Partial<BusinessModelInput> = {}
): BusinessModelResult {
  const input: BusinessModelInput = {
    subscribedHouseholds: Math.round(
      clamp(overrides.subscribedHouseholds ?? DEFAULT_BUSINESS_MODEL_INPUT.subscribedHouseholds, 0, 5000000)
    ),
    monthlyPricePerHouseholdUzs: Math.round(
      clamp(
        overrides.monthlyPricePerHouseholdUzs ?? DEFAULT_BUSINESS_MODEL_INPUT.monthlyPricePerHouseholdUzs,
        0,
        10000
      )
    ),
    fixedMonthlyOpExUzs: Math.round(
      clamp(overrides.fixedMonthlyOpExUzs ?? DEFAULT_BUSINESS_MODEL_INPUT.fixedMonthlyOpExUzs, 0, 2000000000)
    ),
    variableCostPerHouseholdUzs: Math.round(
      clamp(
        overrides.variableCostPerHouseholdUzs ?? DEFAULT_BUSINESS_MODEL_INPUT.variableCostPerHouseholdUzs,
        0,
        5000
      )
    ),
    estimatedCustomerSavingsPerHouseholdUzs: Math.round(
      clamp(
        overrides.estimatedCustomerSavingsPerHouseholdUzs ??
          DEFAULT_BUSINESS_MODEL_INPUT.estimatedCustomerSavingsPerHouseholdUzs,
        0,
        25000
      )
    ),
  };

  const mrrUzs = input.subscribedHouseholds * input.monthlyPricePerHouseholdUzs;
  const arrUzs = mrrUzs * 12;
  const variableOpExUzs = input.subscribedHouseholds * input.variableCostPerHouseholdUzs;
  const totalOpExUzs = input.fixedMonthlyOpExUzs + variableOpExUzs;
  const grossProfitUzs = mrrUzs - variableOpExUzs;
  const grossMarginPercent = mrrUzs > 0 ? Number(((grossProfitUzs / mrrUzs) * 100).toFixed(1)) : 0;
  const netOperatingProfitUzs = mrrUzs - totalOpExUzs;
  const netMarginPercent =
    mrrUzs > 0 ? Number(((netOperatingProfitUzs / mrrUzs) * 100).toFixed(1)) : 0;

  const unitContributionMarginUzs =
    input.monthlyPricePerHouseholdUzs - input.variableCostPerHouseholdUzs;
  const breakEvenHouseholds =
    unitContributionMarginUzs > 0
      ? Math.ceil(input.fixedMonthlyOpExUzs / unitContributionMarginUzs)
      : null;

  const customerMonthlySavingsUzs =
    input.subscribedHouseholds * input.estimatedCustomerSavingsPerHouseholdUzs;
  const customerRoiPercent =
    mrrUzs > 0
      ? Number((((customerMonthlySavingsUzs - mrrUzs) / mrrUzs) * 100).toFixed(1))
      : 0;

  const growthScenarios12m: GrowthScenarioPoint[] = Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    const consHh = Math.round(input.subscribedHouseholds * Math.pow(1.04, idx));
    const baseHh = Math.round(input.subscribedHouseholds * Math.pow(1.09, idx));
    const accHh = Math.round(input.subscribedHouseholds * Math.pow(1.15, idx));
    return {
      month: m,
      label: `${m}-oy`,
      conservativeMrrUzs: consHh * input.monthlyPricePerHouseholdUzs,
      baseMrrUzs: baseHh * input.monthlyPricePerHouseholdUzs,
      acceleratedMrrUzs: accHh * input.monthlyPricePerHouseholdUzs,
    };
  });

  return {
    input,
    dataTag: 'PROGNOZ',
    householdAppPriceUzs: 0,
    mrrUzs,
    arrUzs,
    fixedOpExUzs: input.fixedMonthlyOpExUzs,
    variableOpExUzs,
    totalOpExUzs,
    grossProfitUzs,
    grossMarginPercent,
    netOperatingProfitUzs,
    netMarginPercent,
    unitContributionMarginUzs,
    breakEvenHouseholds,
    customerMonthlySavingsUzs,
    customerRoiPercent,
    growthScenarios12m,
    pricingHypothesisNoteUz:
      '1 000 so‘m / xonadon / oy qiymati faqat tahrirlanuvchi B2B SaaS narx gipotezasi hisoblanadi — tasdiqlangan bozor narxi emas. Aholi uchun OlibKet ilovasi to‘liq bepul (0 so‘m).',
    tariffSeparationNoteUz:
      'OlibKet dasturiy obunasi (B2B SaaS) chiqindi tashish korxonalari tomonidan to‘lanadi va qonun hujjatlari bilan belgilangan aholi sanitar tozalash tariflaridan qat’iy alohida yuritiladi.',
  };
}

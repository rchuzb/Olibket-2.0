import type { AppState } from './types.ts';

export interface ForecastConfig {
  baselineKgPerResidentPerDay: number; // configurable when historical verified measurements are sparse
  pilotVehicleCapacityKg: number;
  serviceThresholdPercent: number; // e.g., 75% of 3200 kg triggers street service recommendation
}

export type DataQualityLevel = 'Yuqori' | 'Orta' | 'BoshlangichTaxminiy';

export interface StreetWasteForecast {
  streetId: string;
  streetName: string;
  mahallaName: string;
  householdCount: number;
  residentCount: number;
  collectionFrequencyPerWeek: number;
  avgHoursSinceLastCollection: number;
  verifiedHistoricalRecordsCount: number;
  demoHistoricalRecordsCount: number;
  currentPendingDemandKg: number;
  dailyAccumulationRateKg: number;
  effectiveKgPerResidentPerDay: number;
  projected24hKg: number;
  projected48hKg: number;
  projected72hKg: number;
  needsServiceIn24h: boolean;
  needsServiceIn48h: boolean;
  needsServiceIn72h: boolean;
  recommendedWindow: '24 soat ichida' | '48 soat ichida' | '72 soat ichida' | '72+ soat (barqaror)';
  uncertaintyPercent: number;
  dataQuality: DataQualityLevel;
  dataQualityLabelUz: string;
  basisNoteUz: string;
}

export interface ForecastOverview {
  generatedAt: string;
  config: ForecastConfig;
  streets: StreetWasteForecast[];
  streetsDue24h: number;
  streetsDue48h: number;
  streetsDue72h: number;
  totalProjected24hKg: number;
  totalProjected72hKg: number;
  overallDataQuality: DataQualityLevel;
  overallDataQualityNoteUz: string;
}

/**
 * Predictive Waste Intelligence Engine:
 * Forecasts street-level waste accumulation for +24h, +48h, and +72h using:
 * - Historical collection records (distinguishing verified HAQIQIY vs DEMO)
 * - Household count & resident count
 * - Time elapsed since last collection
 * - Verified actual waste weights
 * - Active street-level requests & business demand
 * - Collection frequency
 * Clearly reports uncertainty (±%) and data quality, falling back to configurable estimates
 * when historical verified measurements are insufficient.
 */
export function computeWasteForecasts(
  state: AppState,
  overrides: Partial<ForecastConfig> = {},
  nowMs = Date.now()
): ForecastOverview {
  const pilot = state.vehicles.find((v) => v.type === 'Maishiy') ?? state.vehicles[0];
  const config: ForecastConfig = {
    baselineKgPerResidentPerDay: Math.max(
      0.3,
      Math.min(2.5, Number((overrides.baselineKgPerResidentPerDay ?? state.emissionsConfig.baselineKgPerResidentPerDay).toFixed(2)))
    ),
    pilotVehicleCapacityKg: Math.max(
      1000,
      Math.round(overrides.pilotVehicleCapacityKg ?? pilot?.capacityKg ?? 3200)
    ),
    serviceThresholdPercent: Math.max(
      40,
      Math.min(95, Math.round(overrides.serviceThresholdPercent ?? 70))
    ),
  };

  const mahallaMap = new Map(state.mahallas.map((m) => [m.id, m]));
  const thresholdKg = Math.round((config.pilotVehicleCapacityKg * config.serviceThresholdPercent) / 100);

  const forecasts: StreetWasteForecast[] = state.streets.map((street) => {
    const mahalla = mahallaMap.get(street.mahallaId);
    const streetHouseholds = state.households.filter((h) => h.streetId === street.id);
    const householdCount = streetHouseholds.length;
    const residentCount = streetHouseholds.reduce((sum, h) => sum + (h.residentCount || 4), 0);

    // Inspect historical collected stops on this street
    const verifiedStops: number[] = [];
    const demoStops: number[] = [];
    for (const route of state.routes) {
      for (const stop of route.stops) {
        if (stop.streetId !== street.id || stop.status !== 'Olindi') continue;
        const weight = stop.actualKg ?? stop.estimatedKg;
        if (route.source === 'HAQIQIY' && stop.actualKg !== null && stop.actualKg !== undefined) {
          verifiedStops.push(weight);
        } else {
          demoStops.push(weight);
        }
      }
    }

    // Average hours since last collection across households on this street
    const hoursList = streetHouseholds.map((h) => {
      if (!h.lastCollectedAt) return 72;
      const diff = (nowMs - Date.parse(h.lastCollectedAt)) / 3600000;
      return Math.max(0, Math.min(240, diff));
    });
    const avgHoursSinceLastCollection =
      hoursList.length > 0
        ? Number((hoursList.reduce((s, v) => s + v, 0) / hoursList.length).toFixed(1))
        : 48;

    // Current pending demand (explicit requests + due households + active street businesses)
    const activeReqs = state.requests.filter(
      (r) => r.streetId === street.id && (r.status === 'Kutilmoqda' || r.status === 'Rejalashtirilgan')
    );
    const reqMap = new Map(activeReqs.map((r) => [r.householdId, r]));
    let currentPendingDemandKg = 0;
    for (const h of streetHouseholds) {
      const req = reqMap.get(h.id);
      if (req) currentPendingDemandKg += req.estimatedKg;
      else if (h.requiresPickup) currentPendingDemandKg += h.avgWasteKg;
    }
    for (const cnt of state.contracts) {
      if (cnt.status === 'Faol') {
        const biz = state.businesses.find((b) => b.id === cnt.businessId);
        if (biz && biz.streetId === street.id && cnt.requiresPickup) {
          currentPendingDemandKg += cnt.estimatedPickupKg;
        }
      }
    }

    // Calibrate daily accumulation rate from verified weights if >= 5 verified records exist;
    // otherwise blend transparently or use configurable baselineKgPerResidentPerDay.
    const baselineDailyKg = residentCount * config.baselineKgPerResidentPerDay;
    const freqIntervalDays = Math.max(1, 7 / Math.max(1, street.collectionFrequencyPerWeek));

    let effectiveKgPerResidentPerDay = config.baselineKgPerResidentPerDay;
    let dataQuality: DataQualityLevel = 'BoshlangichTaxminiy';
    let uncertaintyPercent = 24;
    let dataQualityLabelUz = 'Boshlang‘ich taxminiy (tarixiy haqiqiy o‘lchovlar yetarli emas)';
    let basisNoteUz = `Sozlanadigan me’yor (${config.baselineKgPerResidentPerDay} kg/kishi/kun × ${residentCount} nafar aholi) va joriy so‘rovlar asosida hisoblandi.`;

    if (verifiedStops.length >= 5) {
      const avgStopKg = verifiedStops.reduce((s, v) => s + v, 0) / verifiedStops.length;
      const avgResidentsPerHh = householdCount > 0 ? residentCount / householdCount : 4.5;
      const observedPerResidentPerDay = avgStopKg / (avgResidentsPerHh * freqIntervalDays);
      // Blend 70% observed verified weight + 30% baseline to prevent wild spikes
      effectiveKgPerResidentPerDay = Number(
        Math.max(0.4, Math.min(2.2, observedPerResidentPerDay * 0.7 + config.baselineKgPerResidentPerDay * 0.3)).toFixed(2)
      );
      dataQuality = 'Yuqori';
      uncertaintyPercent = 10;
      dataQualityLabelUz = `Yuqori (${verifiedStops.length} ta haqiqiy tasdiqlangan o‘lchov mavjud)`;
      basisNoteUz = `${verifiedStops.length} ta haqiqiy o‘lchov vazni va ${residentCount} nafar aholi soni asosida kalibrlandi.`;
    } else if (verifiedStops.length > 0 || demoStops.length > 0) {
      const sampleCount = verifiedStops.length + demoStops.length;
      dataQuality = 'Orta';
      uncertaintyPercent = verifiedStops.length > 0 ? 16 : 19;
      dataQualityLabelUz =
        verifiedStops.length > 0
          ? `O‘rta (${verifiedStops.length} ta haqiqiy + ${demoStops.length} ta DEMO yozuv)`
          : `O‘rta (${demoStops.length} ta DEMO tarixiy yozuv + sozlanadigan me’yor)`;
      basisNoteUz = `${sampleCount} ta tarixiy yozuv mavjud, ammo haqiqiy o‘lchovlar kamligi sababli ${config.baselineKgPerResidentPerDay} kg/kishi/kun me’yori qo‘llandi.`;
    }

    // Add recurring daily business waste generation for this street
    let dailyBusinessKg = 0;
    for (const cnt of state.contracts) {
      if (cnt.status !== 'Faol') continue;
      const biz = state.businesses.find((b) => b.id === cnt.businessId);
      if (!biz || biz.streetId !== street.id) continue;
      const perWeek =
        cnt.serviceFrequency === 'HarKuni' ? 7 : cnt.serviceFrequency === 'Haftada3Marta' ? 3 : 2;
      dailyBusinessKg += (cnt.estimatedPickupKg * perWeek) / 7;
    }

    const dailyAccumulationRateKg = Number(
      (residentCount * effectiveKgPerResidentPerDay + dailyBusinessKg).toFixed(0)
    );

    // Base accumulated waste right now = max(currentPendingDemandKg, uncollected fraction from elapsed hours)
    const elapsedAccumulationEst = Math.round(
      ((avgHoursSinceLastCollection / 24) * baselineDailyKg) * 0.65
    );
    const currentAccumulatedKg = Math.max(currentPendingDemandKg, Math.min(elapsedAccumulationEst, 3200));

    const projected24hKg = Math.round(currentAccumulatedKg + dailyAccumulationRateKg * 1);
    const projected48hKg = Math.round(currentAccumulatedKg + dailyAccumulationRateKg * 2);
    const projected72hKg = Math.round(currentAccumulatedKg + dailyAccumulationRateKg * 3);

    const maxHoursBeforeMandatory = freqIntervalDays * 24;
    const needsServiceIn24h =
      projected24hKg >= thresholdKg ||
      currentPendingDemandKg >= thresholdKg * 0.6 ||
      avgHoursSinceLastCollection + 24 >= maxHoursBeforeMandatory;
    const needsServiceIn48h =
      !needsServiceIn24h &&
      (projected48hKg >= thresholdKg || avgHoursSinceLastCollection + 48 >= maxHoursBeforeMandatory);
    const needsServiceIn72h =
      !needsServiceIn24h &&
      !needsServiceIn48h &&
      (projected72hKg >= thresholdKg || avgHoursSinceLastCollection + 72 >= maxHoursBeforeMandatory);

    const recommendedWindow = needsServiceIn24h
      ? '24 soat ichida'
      : needsServiceIn48h
        ? '48 soat ichida'
        : needsServiceIn72h
          ? '72 soat ichida'
          : '72+ soat (barqaror)';

    return {
      streetId: street.id,
      streetName: street.name,
      mahallaName: mahalla?.name ?? '',
      householdCount,
      residentCount,
      collectionFrequencyPerWeek: street.collectionFrequencyPerWeek,
      avgHoursSinceLastCollection,
      verifiedHistoricalRecordsCount: verifiedStops.length,
      demoHistoricalRecordsCount: demoStops.length,
      currentPendingDemandKg,
      dailyAccumulationRateKg,
      effectiveKgPerResidentPerDay,
      projected24hKg,
      projected48hKg,
      projected72hKg,
      needsServiceIn24h,
      needsServiceIn48h,
      needsServiceIn72h,
      recommendedWindow,
      uncertaintyPercent,
      dataQuality,
      dataQualityLabelUz,
      basisNoteUz,
    };
  });

  // Sort most urgent streets first
  forecasts.sort((a, b) => b.projected24hKg - a.projected24hKg);

  const highCount = forecasts.filter((f) => f.dataQuality === 'Yuqori').length;
  const midCount = forecasts.filter((f) => f.dataQuality === 'Orta').length;
  const overallDataQuality: DataQualityLevel =
    highCount === forecasts.length && forecasts.length > 0
      ? 'Yuqori'
      : highCount + midCount > 0
        ? 'Orta'
        : 'BoshlangichTaxminiy';

  const overallDataQualityNoteUz =
    overallDataQuality === 'Yuqori'
      ? 'Barcha ko‘chalar bo‘yicha yetarli haqiqiy o‘lchovlar yig‘ilgan.'
      : overallDataQuality === 'Orta'
        ? 'Qisman haqiqiy/DEMO tarixiy yozuvlar va sozlanadigan aholi me’yorlari birgalikda ishlatilmoqda. Haqiqiy reyslar ko‘payishi bilan noaniqlik (±%) kamayadi.'
        : 'Tarixiy haqiqiy o‘lchovlar yetarli emas — sozlanadigan taxminiy koeffitsiyent qo‘llanmoqda.';

  return {
    generatedAt: new Date(nowMs).toISOString(),
    config,
    streets: forecasts,
    streetsDue24h: forecasts.filter((f) => f.needsServiceIn24h).length,
    streetsDue48h: forecasts.filter((f) => f.needsServiceIn24h || f.needsServiceIn48h).length,
    streetsDue72h: forecasts.filter(
      (f) => f.needsServiceIn24h || f.needsServiceIn48h || f.needsServiceIn72h
    ).length,
    totalProjected24hKg: forecasts.reduce((s, f) => s + f.projected24hKg, 0),
    totalProjected72hKg: forecasts.reduce((s, f) => s + f.projected72hKg, 0),
    overallDataQuality,
    overallDataQualityNoteUz,
  };
}

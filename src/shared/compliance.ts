import type {
  AppState,
  Household,
  LegalComplianceConfig,
  ServicePointCategory,
} from './types.ts';

export const DEFAULT_LEGAL_COMPLIANCE_CONFIG: LegalComplianceConfig = {
  resolutionReference:
    'O‘zbekiston Respublikasi Vazirlar Mahkamasining 2019-yil 6-fevraldagi 95-son qarori 16-bandi (2025-yil 16-oktabrdagi 648-son qaror tahririda)',
  officialSourceUrl: 'https://lex.uz/docs/-4191475',
  maxDaysByCategory: {
    shahar_xonadon: 3, // Shahar yakka tartibdagi xonadonlar: har 3 kunda
    boshqa_xonadon: 7, // Boshqa hudud yakka tartibdagi xonadonlar: har 7 kunda
    shahar_punkt: 1, // Shahar chiqindi yig‘ish shoxobchalari: har kuni
    boshqa_punkt: 2, // Boshqa hudud chiqindi yig‘ish shoxobchalari: har 2 kunda
  },
  alertBeforeHours: 12,
};

export const SERVICE_CATEGORY_LABELS: Record<ServicePointCategory, string> = {
  shahar_xonadon: 'Shahar yakka xonadoni (maks. 3 kun)',
  boshqa_xonadon: 'Boshqa hudud xonadoni (maks. 7 kun)',
  shahar_punkt: 'Shahar chiqindi yig‘ish punkti (har kuni)',
  boshqa_punkt: 'Boshqa hudud chiqindi punkti (maks. 2 kun)',
};

export type ComplianceStatus = 'Qonuniy' | 'Yaqinlashmoqda' | 'MuddatiOtgan';

export interface HouseholdComplianceItem {
  householdId: string;
  householdCode: string;
  ownerName: string;
  mahallaId: string;
  mahallaName: string;
  streetId: string;
  streetName: string;
  houseNumber: number;
  serviceCategory: ServicePointCategory;
  legalMaxDays: number;
  localScheduleIntervalDays: number | null;
  effectiveIntervalDays: number;
  usesStricterLocalSchedule: boolean;
  lastCollectedAt: string | null;
  effectiveDeadlineIso: string;
  hoursRemaining: number;
  status: ComplianceStatus;
  overridesDemandThreshold: boolean;
}

export interface LegalComplianceReport {
  config: LegalComplianceConfig;
  evaluatedAt: string;
  totalPoints: number;
  compliantCount: number;
  approachingCount: number;
  overdueCount: number;
  compliancePercent: number;
  localStricterCount: number;
  byCategory: Array<{
    category: ServicePointCategory;
    label: string;
    legalMaxDays: number;
    total: number;
    overdue: number;
    approaching: number;
    compliant: number;
  }>;
  urgentItems: HouseholdComplianceItem[];
  allItems: HouseholdComplianceItem[];
}

/**
 * Returns the effective maximum service interval in days.
 * Locally approved schedules that are MORE frequent (smaller interval) override the statutory maximum,
 * while less frequent local schedules are strictly capped at the statutory maximum (VMQ 95 / 648).
 */
export function getEffectiveIntervalDays(
  category: ServicePointCategory,
  localScheduleIntervalDays: number | null | undefined,
  config: LegalComplianceConfig = DEFAULT_LEGAL_COMPLIANCE_CONFIG
): {
  legalMaxDays: number;
  effectiveIntervalDays: number;
  usesStricterLocalSchedule: boolean;
} {
  const legalMaxDays = config.maxDaysByCategory[category] ?? 3;
  if (
    typeof localScheduleIntervalDays === 'number' &&
    Number.isFinite(localScheduleIntervalDays) &&
    localScheduleIntervalDays >= 1 &&
    localScheduleIntervalDays < legalMaxDays
  ) {
    return {
      legalMaxDays,
      effectiveIntervalDays: Number(localScheduleIntervalDays.toFixed(1)),
      usesStricterLocalSchedule: true,
    };
  }
  return {
    legalMaxDays,
    effectiveIntervalDays: legalMaxDays,
    usesStricterLocalSchedule: false,
  };
}

/**
 * Computes the next legal mandatory deadline ONLY after an actual verified pickup.
 * Unvisited households (ChiqindiYoq, Bajarilmadi, breakdown, rejected route) MUST NEVER call this.
 */
export function computeNextDeadlineAfterActualCollection(
  household: Pick<Household, 'serviceCategory' | 'localScheduleIntervalDays'>,
  collectedAtMs: number,
  config: LegalComplianceConfig = DEFAULT_LEGAL_COMPLIANCE_CONFIG
): string {
  const { effectiveIntervalDays } = getEffectiveIntervalDays(
    household.serviceCategory ?? 'shahar_xonadon',
    household.localScheduleIntervalDays,
    config
  );
  return new Date(collectedAtMs + effectiveIntervalDays * 24 * 3600 * 1000).toISOString();
}

/**
 * Computes the binding legal deadline for an individual household/point:
 * - Takes the earliest (strictest) of:
 *   (a) lastCollectedAt + effectiveIntervalDays (statutory Resolution 95/648 limit), and
 *   (b) existing household.mandatoryDeadline (so preserved or tighter deadlines are never relaxed).
 */
export function computeHouseholdEffectiveDeadlineIso(
  household: Household,
  config: LegalComplianceConfig = DEFAULT_LEGAL_COMPLIANCE_CONFIG
): string {
  const { effectiveIntervalDays } = getEffectiveIntervalDays(
    household.serviceCategory ?? 'shahar_xonadon',
    household.localScheduleIntervalDays,
    config
  );
  const storedDeadlineMs = Date.parse(household.mandatoryDeadline);

  if (household.lastCollectedAt) {
    const statutoryFromLastMs =
      Date.parse(household.lastCollectedAt) + effectiveIntervalDays * 24 * 3600 * 1000;
    if (Number.isFinite(statutoryFromLastMs)) {
      if (Number.isFinite(storedDeadlineMs)) {
        return new Date(Math.min(storedDeadlineMs, statutoryFromLastMs)).toISOString();
      }
      return new Date(statutoryFromLastMs).toISOString();
    }
  }

  return Number.isFinite(storedDeadlineMs)
    ? household.mandatoryDeadline
    : new Date().toISOString();
}

/**
 * Evaluates full legal compliance across every household and collection point.
 */
export function computeLegalComplianceReport(
  state: AppState,
  nowMs = Date.now(),
  companyIdFilter?: string | null
): LegalComplianceReport {
  const config = state.legalComplianceConfig ?? DEFAULT_LEGAL_COMPLIANCE_CONFIG;
  const mahallaMap = new Map(state.mahallas.map((m) => [m.id, m]));
  const streetMap = new Map(state.streets.map((s) => [s.id, s]));

  const filteredHouseholds = companyIdFilter
    ? state.households.filter((h) => {
        const m = mahallaMap.get(h.mahallaId);
        return m?.sanitationCompanyId === companyIdFilter;
      })
    : state.households;

  const allItems: HouseholdComplianceItem[] = filteredHouseholds.map((hh) => {
    const mah = mahallaMap.get(hh.mahallaId);
    const st = streetMap.get(hh.streetId);
    const category: ServicePointCategory =
      hh.serviceCategory ?? mah?.defaultServiceCategory ?? 'shahar_xonadon';
    const localInterval = hh.localScheduleIntervalDays ?? mah?.localScheduleIntervalDays ?? null;
    const { legalMaxDays, effectiveIntervalDays, usesStricterLocalSchedule } =
      getEffectiveIntervalDays(category, localInterval, config);

    const effectiveDeadlineIso = computeHouseholdEffectiveDeadlineIso(
      { ...hh, serviceCategory: category, localScheduleIntervalDays: localInterval },
      config
    );
    const hoursRemaining = Number(
      ((Date.parse(effectiveDeadlineIso) - nowMs) / 3600000).toFixed(1)
    );

    let status: ComplianceStatus = 'Qonuniy';
    if (hoursRemaining < 0) {
      status = 'MuddatiOtgan';
    } else if (hoursRemaining <= config.alertBeforeHours) {
      status = 'Yaqinlashmoqda';
    }

    return {
      householdId: hh.id,
      householdCode: hh.code,
      ownerName: hh.ownerName,
      mahallaId: hh.mahallaId,
      mahallaName: mah?.name ?? hh.mahallaId,
      streetId: hh.streetId,
      streetName: st?.name ?? hh.streetId,
      houseNumber: hh.houseNumber,
      serviceCategory: category,
      legalMaxDays,
      localScheduleIntervalDays: localInterval,
      effectiveIntervalDays,
      usesStricterLocalSchedule,
      lastCollectedAt: hh.lastCollectedAt,
      effectiveDeadlineIso,
      hoursRemaining,
      status,
      overridesDemandThreshold: hoursRemaining <= 24,
    };
  });

  const overdueCount = allItems.filter((i) => i.status === 'MuddatiOtgan').length;
  const approachingCount = allItems.filter((i) => i.status === 'Yaqinlashmoqda').length;
  const compliantCount = allItems.length - overdueCount - approachingCount;
  const localStricterCount = allItems.filter((i) => i.usesStricterLocalSchedule).length;
  const compliancePercent =
    allItems.length > 0
      ? Number((((allItems.length - overdueCount) / allItems.length) * 100).toFixed(1))
      : 100;

  const categories: ServicePointCategory[] = [
    'shahar_xonadon',
    'boshqa_xonadon',
    'shahar_punkt',
    'boshqa_punkt',
  ];

  const byCategory = categories.map((category) => {
    const list = allItems.filter((i) => i.serviceCategory === category);
    return {
      category,
      label: SERVICE_CATEGORY_LABELS[category],
      legalMaxDays: config.maxDaysByCategory[category],
      total: list.length,
      overdue: list.filter((i) => i.status === 'MuddatiOtgan').length,
      approaching: list.filter((i) => i.status === 'Yaqinlashmoqda').length,
      compliant: list.filter((i) => i.status === 'Qonuniy').length,
    };
  });

  const urgentItems = allItems
    .filter((i) => i.status === 'MuddatiOtgan' || i.status === 'Yaqinlashmoqda')
    .sort((a, b) => a.hoursRemaining - b.hoursRemaining);

  return {
    config,
    evaluatedAt: new Date(nowMs).toISOString(),
    totalPoints: allItems.length,
    compliantCount,
    approachingCount,
    overdueCount,
    compliancePercent,
    localStricterCount,
    byCategory,
    urgentItems,
    allItems,
  };
}

export function formatDeadlineCountdownUz(hoursRemaining: number): string {
  if (hoursRemaining < 0) {
    const overdueHrs = Math.abs(hoursRemaining);
    if (overdueHrs >= 24) {
      const days = Math.floor(overdueHrs / 24);
      const hrs = Math.round(overdueHrs % 24);
      return `${days} kun ${hrs} soat kechikkan`;
    }
    return `${Math.max(1, Math.round(overdueHrs))} soat kechikkan`;
  }
  if (hoursRemaining >= 24) {
    const days = Math.floor(hoursRemaining / 24);
    const hrs = Math.round(hoursRemaining % 24);
    return `${days} kun ${hrs} soat qoldi`;
  }
  return `${Math.max(0, Math.round(hoursRemaining))} soat qoldi`;
}

/**
 * Automatically regenerates recurring collection obligations for:
 * 1) Households whose effective legal/local deadline is within 24h or overdue
 * 2) Active business contracts whose recurring service interval has elapsed
 * Never relaxes or extends an existing earlier deadline.
 */
export function regenerateRecurringObligations(
  state: AppState,
  nowMs = Date.now()
): { regeneratedHouseholds: number; regeneratedContracts: number } {
  const config = state.legalComplianceConfig ?? DEFAULT_LEGAL_COMPLIANCE_CONFIG;
  let regeneratedHouseholds = 0;
  let regeneratedContracts = 0;

  for (const hh of state.households) {
    const effectiveIso = computeHouseholdEffectiveDeadlineIso(hh, config);
    const effectiveMs = Date.parse(effectiveIso);
    const storedMs = Date.parse(hh.mandatoryDeadline);
    // Keep strictly the earliest deadline (never extend)
    if (Number.isFinite(effectiveMs) && (!Number.isFinite(storedMs) || effectiveMs < storedMs)) {
      hh.mandatoryDeadline = effectiveIso;
    }
    const bindingMs = Date.parse(hh.mandatoryDeadline);
    if (!hh.requiresPickup && Number.isFinite(bindingMs) && bindingMs <= nowMs + 24 * 3600 * 1000) {
      hh.requiresPickup = true;
      regeneratedHouseholds += 1;
    }
  }

  for (const cnt of state.contracts) {
    if (cnt.status !== 'Faol') continue;
    const intervalDays =
      cnt.serviceFrequency === 'HarKuni'
        ? 1
        : cnt.serviceFrequency === 'Haftada3Marta'
          ? 2.33
          : 3.5;
    if (cnt.lastCollectedAt) {
      const nextDueMs = Date.parse(cnt.lastCollectedAt) + intervalDays * 24 * 3600 * 1000;
      const storedMs = Date.parse(cnt.nextMandatoryDeadline);
      if (Number.isFinite(nextDueMs) && (!Number.isFinite(storedMs) || nextDueMs < storedMs)) {
        cnt.nextMandatoryDeadline = new Date(nextDueMs).toISOString();
      }
    }
    const deadlineMs = Date.parse(cnt.nextMandatoryDeadline);
    if (!cnt.requiresPickup && Number.isFinite(deadlineMs) && deadlineMs <= nowMs + 12 * 3600 * 1000) {
      cnt.requiresPickup = true;
      regeneratedContracts += 1;
    }
  }

  return { regeneratedHouseholds, regeneratedContracts };
}


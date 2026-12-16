import type { AppState, CollectionRequest, DriverGpsTelemetry, Household, RoutePlan } from './types';

export type WasteQuantityCategory = 'Kam' | 'Ortacha' | 'Kop';

export interface QuantityCategoryOption {
  id: WasteQuantityCategory;
  labelUz: string;
  hintUz: string;
  estimatedKg: number;
}

/**
 * Configurable category-to-weight mapping for citizen waste requests.
 * Residents choose simple everyday categories ("Kam", "O‘rtacha", "Ko‘p")
 * and never have to calculate or manually enter kilograms.
 */
export const HOUSEHOLD_QUANTITY_CATEGORY_CONFIG: Record<
  WasteQuantityCategory,
  QuantityCategoryOption
> = {
  Kam: {
    id: 'Kam',
    labelUz: 'Kam',
    hintUz: '1–2 ta paket',
    estimatedKg: 25,
  },
  Ortacha: {
    id: 'Ortacha',
    labelUz: 'O‘rtacha',
    hintUz: '3–4 ta paket',
    estimatedKg: 55,
  },
  Kop: {
    id: 'Kop',
    labelUz: 'Ko‘p',
    hintUz: 'Katta to‘plam',
    estimatedKg: 95,
  },
};

export const HOUSEHOLD_QUANTITY_OPTIONS: QuantityCategoryOption[] = [
  HOUSEHOLD_QUANTITY_CATEGORY_CONFIG.Kam,
  HOUSEHOLD_QUANTITY_CATEGORY_CONFIG.Ortacha,
  HOUSEHOLD_QUANTITY_CATEGORY_CONFIG.Kop,
];

export function resolveHouseholdQuantityCategory(
  category: WasteQuantityCategory,
  customOverrides?: Partial<Record<WasteQuantityCategory, number>>
): { category: WasteQuantityCategory; estimatedKg: number; quantityLabel: string } {
  const base = HOUSEHOLD_QUANTITY_CATEGORY_CONFIG[category] ?? HOUSEHOLD_QUANTITY_CATEGORY_CONFIG.Ortacha;
  const overrideKg = customOverrides?.[base.id];
  const estimatedKg =
    typeof overrideKg === 'number' && Number.isFinite(overrideKg) && overrideKg >= 5 && overrideKg <= 2000
      ? Math.round(overrideKg)
      : base.estimatedKg;

  return {
    category: base.id,
    estimatedKg,
    quantityLabel: `${base.labelUz} (${base.hintUz})`,
  };
}

export function inferQuantityCategoryFromKg(kg: number): WasteQuantityCategory {
  if (kg <= 38) return 'Kam';
  if (kg >= 78) return 'Kop';
  return 'Ortacha';
}

export type SimpleHouseholdStatus =
  | 'TayyorEmass'
  | 'SorovQabulQilindi'
  | 'MashinaYolda'
  | 'TasdiqlashKutilmoqda'
  | 'ChiqindiOlibKetildi';

export interface HouseholdOperationalStatus {
  status: SimpleHouseholdStatus;
  labelUz: string;
  helperUz: string;
  activeRequest: CollectionRequest | null;
  latestCompletedRequest: CollectionRequest | null;
  activeRoute: RoutePlan | null;
  assignedScheduledRoute: RoutePlan | null;
  stopsAheadCount: number | null;
  realGps: DriverGpsTelemetry | null;
  hasActiveRequest: boolean;
  needsConfirmation: boolean;
}

/**
 * Computes a resident's simple, honest operational status strictly from real
 * requests, routes, and active driver GPS telemetry.
 * Never fabricates vehicle movement, GPS coordinates, or arrival times.
 */
export function computeHouseholdOperationalStatus(
  state: AppState,
  household: Household
): HouseholdOperationalStatus {
  const hhRequests = state.requests.filter((r) => r.householdId === household.id);

  // 1. Check if collection was marked completed by driver and awaits resident confirmation
  const awaitingConfirmReq =
    hhRequests.find((r) => r.status === 'YigibOlingan') ?? null;

  // 2. Check if there is an active pending or scheduled request
  const activeReq =
    awaitingConfirmReq ??
    hhRequests.find((r) => r.status === 'Kutilmoqda' || r.status === 'Rejalashtirilgan') ??
    null;

  // 3. Find any IN-PROGRESS ("Jarayonda") route that actually includes this household
  const activeRoute =
    state.routes.find(
      (rt) =>
        rt.status === 'Jarayonda' &&
        rt.stops.some(
          (st) =>
            (st.targetId === household.id || (activeReq && st.requestId === activeReq.id)) &&
            st.status === 'Kutilmoqda'
        )
    ) ?? null;

  // 4. Find any APPROVED ("Tasdiqlangan") route that includes this household (driver not yet en route)
  const assignedScheduledRoute =
    state.routes.find(
      (rt) =>
        rt.status === 'Tasdiqlangan' &&
        rt.stops.some(
          (st) =>
            (st.targetId === household.id || (activeReq && st.requestId === activeReq.id)) &&
            st.status === 'Kutilmoqda'
        )
    ) ?? null;

  // Real GPS telemetry ONLY if driver actively enabled real device GPS shift
  const routeDriverId = activeRoute?.driverId ?? null;
  const telemetry = routeDriverId ? state.driverTelemetry?.[routeDriverId] : undefined;
  const realGps =
    telemetry && telemetry.shiftActive && telemetry.source === 'HAQIQIY_GPS'
      ? telemetry
      : null;

  // Compute deterministic stops ahead ONLY when route is genuinely Jarayonda
  let stopsAheadCount: number | null = null;
  if (activeRoute) {
    const targetIdx = activeRoute.stops.findIndex(
      (st) =>
        (st.targetId === household.id || (activeReq && st.requestId === activeReq.id)) &&
        st.status === 'Kutilmoqda'
    );
    if (targetIdx >= 0) {
      stopsAheadCount = activeRoute.stops
        .slice(0, targetIdx)
        .filter((st) => st.status === 'Kutilmoqda').length;
    }
  }

  const latestCompletedRequest =
    hhRequests.find((r) => r.status === 'Tasdiqlangan') ?? null;

  if (awaitingConfirmReq) {
    return {
      status: 'TasdiqlashKutilmoqda',
      labelUz: 'Tasdiqlashingiz kutilmoqda',
      helperUz: 'Haydovchi chiqindini olib ketganini belgiladi. Olib ketilganini tasdiqlang.',
      activeRequest: awaitingConfirmReq,
      latestCompletedRequest,
      activeRoute: null,
      assignedScheduledRoute: null,
      stopsAheadCount: null,
      realGps: null,
      hasActiveRequest: true,
      needsConfirmation: true,
    };
  }

  if (activeRoute) {
    return {
      status: 'MashinaYolda',
      labelUz: 'Mashina yo‘lda',
      helperUz:
        stopsAheadCount === 0
          ? 'Chiqindi mashinasi keyingi manzil sifatida sizning uyingizga kelmoqda.'
          : `Chiqindi mashinasi ko‘changizda ishlamoqda (sizdan oldin ${stopsAheadCount} ta uy bor).`,
      activeRequest: activeReq,
      latestCompletedRequest,
      activeRoute,
      assignedScheduledRoute: null,
      stopsAheadCount,
      realGps,
      hasActiveRequest: Boolean(activeReq),
      needsConfirmation: false,
    };
  }

  if (activeReq) {
    return {
      status: 'SorovQabulQilindi',
      labelUz: 'So‘rov qabul qilindi',
      helperUz: assignedScheduledRoute
        ? 'So‘rovingiz qabul qilindi va mashina biriktirildi. Haydovchi yo‘lga chiqqanda xabar beriladi.'
        : 'So‘rovingiz dispetcherga yetkazildi. Mashina biriktirilishi kutilmoqda.',
      activeRequest: activeReq,
      latestCompletedRequest,
      activeRoute: null,
      assignedScheduledRoute,
      stopsAheadCount: null,
      realGps: null,
      hasActiveRequest: true,
      needsConfirmation: false,
    };
  }

  if (latestCompletedRequest) {
    return {
      status: 'ChiqindiOlibKetildi',
      labelUz: 'Chiqindi olib ketildi',
      helperUz: 'Oxirgi yig‘im tasdiqlangan. Yangi chiqindi tayyor bo‘lsa, tugmani bosing.',
      activeRequest: null,
      latestCompletedRequest,
      activeRoute: null,
      assignedScheduledRoute: null,
      stopsAheadCount: null,
      realGps: null,
      hasActiveRequest: false,
      needsConfirmation: false,
    };
  }

  return {
    status: 'TayyorEmass',
    labelUz: 'Reja bo‘yicha xizmat',
    helperUz: 'Chiqindingiz tayyor bo‘lsa, «Chiqindim tayyor» tugmasini bosing.',
    activeRequest: null,
    latestCompletedRequest: null,
    activeRoute: null,
    assignedScheduledRoute: null,
    stopsAheadCount: null,
    realGps: null,
    hasActiveRequest: false,
    needsConfirmation: false,
  };
}

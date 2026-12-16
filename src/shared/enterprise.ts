import type { AppState, SanitationCompany } from './types.ts';

/**
 * Generates a deterministic, unique, non-sensitive household QR token.
 * Contains NO personal information (no owner name, phone number, or full address).
 */
export function generateHouseholdQrToken(householdCode: string, householdId: string): string {
  const cleanCode = householdCode.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 10);
  // Deterministic 4-char FNV-1a checksum suffix (non-PII)
  let hash = 2166136261;
  const input = `OLIBKET-QR:${householdId}:${cleanCode}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36).toUpperCase().padStart(5, '0').slice(0, 5);
  return `OK-HH-${cleanCode}-${suffix}`;
}

export interface EnterpriseFinancialSummary {
  companyId: string;
  companyName: string;
  district: string;
  subscriptionPlan: 'Pilot' | 'Standart' | 'Korporativ';
  activeStaffCount: number;
  revokedStaffCount: number;
  invitedStaffCount: number;
  vehiclesCount: number;
  mahallasCount: number;
  householdsCount: number;
  // Strictly separated OlibKet SaaS/Platform Revenue vs Official Sanitation Tariffs
  olibketSaasMonthlyRevenueUzs: number;
  olibketCommercialCommissionUzs: number;
  olibketTotalPlatformRevenueUzs: number;
  officialHouseholdTariffProjectedMonthlyUzs: number;
  officialBusinessContractsMonthlyUzs: number;
  officialTotalSanitationTariffRevenueUzs: number;
  fleetMaintenanceExpensesUzs: number;
  estimatedFuelCostUzs: number;
  totalCompanyOperatingCostUzs: number;
}

export function computeEnterpriseSummary(
  state: AppState,
  companyIdFilter?: string | null
): {
  companies: EnterpriseFinancialSummary[];
  totals: {
    olibketTotalPlatformRevenueUzs: number;
    officialTotalSanitationTariffRevenueUzs: number;
    totalCompanyOperatingCostUzs: number;
  };
  separationDisclosureUz: string;
} {
  const targetCompanies: SanitationCompany[] = companyIdFilter
    ? state.sanitationCompanies.filter((c) => c.id === companyIdFilter)
    : state.sanitationCompanies;

  const hhTariff =
    state.tariffs.find((t) => t.category === 'Aholi' && t.active)?.priceUzs ?? 28000;
  const dieselPrice = state.emissionsConfig?.dieselPriceUzsPerLiter ?? 12800;

  const summaries: EnterpriseFinancialSummary[] = targetCompanies.map((cmp) => {
    const mahallas = state.mahallas.filter((m) => m.sanitationCompanyId === cmp.id);
    const mahallaIds = new Set(mahallas.map((m) => m.id));
    const households = state.households.filter((h) => mahallaIds.has(h.mahallaId));
    const vehicles = state.vehicles.filter((v) => v.sanitationCompanyId === cmp.id);
    const vehicleIds = new Set(vehicles.map((v) => v.id));

    const staff = (state.enterpriseStaff ?? []).filter((s) => s.companyId === cmp.id);
    const activeStaffCount = staff.filter((s) => s.status === 'Faol').length;
    const revokedStaffCount = staff.filter((s) => s.status === 'BekorQilingan').length;
    const invitedStaffCount = staff.filter((s) => s.status === 'TaklifQilingan').length;

    const subscriptionPlan = cmp.subscriptionPlan ?? 'Standart';
    const olibketSaasMonthlyRevenueUzs =
      cmp.monthlySaasFeeUzs ??
      (subscriptionPlan === 'Korporativ' ? 12500000 : subscriptionPlan === 'Standart' ? 6500000 : 2900000);

    const commissionRate = (cmp.commercialFeePerSpecialOrderPercent ?? 8) / 100;
    const companySpecialOrders = state.specialOrders.filter(
      (o) =>
        mahallaIds.has(o.mahallaId) &&
        (o.status === 'Yakunlandi' || o.status === 'Tasdiqlangan')
    );
    const olibketCommercialCommissionUzs = Math.round(
      companySpecialOrders.reduce((s, o) => s + (o.quotedPriceUzs ?? 0) * commissionRate, 0)
    );
    const olibketTotalPlatformRevenueUzs =
      olibketSaasMonthlyRevenueUzs + olibketCommercialCommissionUzs;

    const officialHouseholdTariffProjectedMonthlyUzs = households.length * hhTariff;
    const activeContracts = state.contracts.filter((cnt) => {
      if (cnt.status !== 'Faol') return false;
      const biz = state.businesses.find((b) => b.id === cnt.businessId);
      return biz ? mahallaIds.has(biz.mahallaId) : false;
    });
    const officialBusinessContractsMonthlyUzs = activeContracts.reduce(
      (s, c) => s + c.monthlyTariffUzs,
      0
    );
    const officialTotalSanitationTariffRevenueUzs =
      officialHouseholdTariffProjectedMonthlyUzs + officialBusinessContractsMonthlyUzs;

    const fleetMaintenanceExpensesUzs = (state.maintenanceRecords ?? [])
      .filter((r) => vehicleIds.has(r.vehicleId))
      .reduce((s, r) => s + r.costUzs, 0);

    const companyFuelL = state.routes
      .filter(
        (r) =>
          vehicleIds.has(r.vehicleId) &&
          (r.status === 'Yakunlangan' || r.status === 'Jarayonda' || r.status === 'Buzilgan')
      )
      .reduce((s, r) => s + r.estimatedFuelL, 0);
    const estimatedFuelCostUzs = Math.round(companyFuelL * dieselPrice);

    return {
      companyId: cmp.id,
      companyName: cmp.name,
      district: cmp.district,
      subscriptionPlan,
      activeStaffCount,
      revokedStaffCount,
      invitedStaffCount,
      vehiclesCount: vehicles.length,
      mahallasCount: mahallas.length,
      householdsCount: households.length,
      olibketSaasMonthlyRevenueUzs,
      olibketCommercialCommissionUzs,
      olibketTotalPlatformRevenueUzs,
      officialHouseholdTariffProjectedMonthlyUzs,
      officialBusinessContractsMonthlyUzs,
      officialTotalSanitationTariffRevenueUzs,
      fleetMaintenanceExpensesUzs,
      estimatedFuelCostUzs,
      totalCompanyOperatingCostUzs: fleetMaintenanceExpensesUzs + estimatedFuelCostUzs,
    };
  });

  return {
    companies: summaries,
    totals: {
      olibketTotalPlatformRevenueUzs: summaries.reduce(
        (s, c) => s + c.olibketTotalPlatformRevenueUzs,
        0
      ),
      officialTotalSanitationTariffRevenueUzs: summaries.reduce(
        (s, c) => s + c.officialTotalSanitationTariffRevenueUzs,
        0
      ),
      totalCompanyOperatingCostUzs: summaries.reduce(
        (s, c) => s + c.totalCompanyOperatingCostUzs,
        0
      ),
    },
    separationDisclosureUz:
      'Moliyaviy shaffoflik: OlibKet SaaS obuna va tijorat platforma komissiyasi rasmiy davlat sanitar tozalash tariflaridan (aholi va YATT/MChJ tushumlaridan) qat’iy ajratilgan holda hisoblanadi.',
  };
}

/**
 * Pure Haversine distance in meters between two GPS coordinates.
 */
export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

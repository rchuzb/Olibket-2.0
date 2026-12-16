import type { AppState, Vehicle } from './types.ts';

export type MaintenanceReminderSeverity = 'MuddatiOtgan' | 'Yaqinlashmoqda' | 'Normal';

export interface MaintenanceReminder {
  vehicleId: string;
  plateNumber: string;
  model: string;
  severity: MaintenanceReminderSeverity;
  reasonUz: string;
  kmRemaining: number;
  hoursRemaining: number;
  daysToInspection: number;
  blocksRouting: boolean;
}

export interface FleetMaintenanceSummary {
  reminders: MaintenanceReminder[];
  totalRepairExpenseUzs: number;
  actualRepairExpenseUzs: number;
  demoRepairExpenseUzs: number;
  vehiclesUnderMaintenanceCount: number;
  vehiclesDueSoonCount: number;
  vehiclesOverdueCount: number;
  methodologyDisclosureUz: string;
}

/**
 * Checks whether a vehicle is legally & mechanically eligible to accept new routes.
 * Vehicles under maintenance (Tamirda) or broken (Buzilgan) are strictly blocked.
 */
export function isVehicleEligibleForRouting(vehicle: Vehicle): boolean {
  return vehicle.status === 'Faol' || vehicle.status === 'Zaxira';
}

export function computeFleetMaintenanceSummary(
  state: AppState,
  nowMs = Date.now(),
  companyIdFilter?: string | null
): FleetMaintenanceSummary {
  const vehicles = companyIdFilter
    ? state.vehicles.filter((v) => v.sanitationCompanyId === companyIdFilter)
    : state.vehicles;
  const vehicleIds = new Set(vehicles.map((v) => v.id));

  const records = (state.maintenanceRecords ?? []).filter((r) => vehicleIds.has(r.vehicleId));

  let actualRepairExpenseUzs = 0;
  let demoRepairExpenseUzs = 0;
  for (const r of records) {
    if (r.source === 'DEMO') demoRepairExpenseUzs += r.costUzs;
    else actualRepairExpenseUzs += r.costUzs;
  }

  const reminders: MaintenanceReminder[] = vehicles.map((v) => {
    const kmRemaining = Math.round((v.nextServiceMileageKm ?? v.mileageKm + 5000) - v.mileageKm);
    const nextServiceHours =
      (v.lastServiceWorkingHours ?? 0) + (v.maintenanceIntervalHours ?? 250);
    const hoursRemaining = Math.round(nextServiceHours - v.workingHours);
    const inspMs = Date.parse(v.nextInspectionDueDate);
    const daysToInspection = Number.isFinite(inspMs)
      ? Math.round((inspMs - nowMs) / (24 * 3600 * 1000))
      : 30;

    const reasons: string[] = [];
    let severity: MaintenanceReminderSeverity = 'Normal';

    if (v.status === 'Tamirda' || v.status === 'Buzilgan') {
      severity = 'MuddatiOtgan';
      reasons.push(
        v.status === 'Tamirda'
          ? 'Texnika hozir ta’mirda — yangi reyslarga biriktirish bloklangan'
          : 'Texnika nosoz holatda — ta’mir va tekshiruv talab etiladi'
      );
    }

    if (kmRemaining <= 0) {
      severity = 'MuddatiOtgan';
      reasons.push(`Rejali TO masofasi ${Math.abs(kmRemaining)} km ga oshgan`);
    } else if (kmRemaining <= 750) {
      if (severity !== 'MuddatiOtgan') severity = 'Yaqinlashmoqda';
      reasons.push(`Keyingi TO gacha ${kmRemaining} km qoldi`);
    }

    if (hoursRemaining <= 0) {
      severity = 'MuddatiOtgan';
      reasons.push(`Moto-soat limiti ${Math.abs(hoursRemaining)} soatga oshgan`);
    } else if (hoursRemaining <= 35) {
      if (severity !== 'MuddatiOtgan') severity = 'Yaqinlashmoqda';
      reasons.push(`Moto-soat bo‘yicha TO gacha ${hoursRemaining} soat qoldi`);
    }

    if (daysToInspection <= 0) {
      severity = 'MuddatiOtgan';
      reasons.push(`Texnik ko‘rik muddati ${Math.abs(daysToInspection)} kun oldin tugagan`);
    } else if (daysToInspection <= 14) {
      if (severity !== 'MuddatiOtgan') severity = 'Yaqinlashmoqda';
      reasons.push(`Texnik ko‘rik muddatiga ${daysToInspection} kun qoldi`);
    }

    if (reasons.length === 0) {
      reasons.push(
        `Texnik holat me’yorda · TO gacha ${kmRemaining.toLocaleString('uz-UZ')} km, ko‘rikgacha ${daysToInspection} kun`
      );
    }

    return {
      vehicleId: v.id,
      plateNumber: v.plateNumber,
      model: v.model,
      severity,
      reasonUz: reasons.join(' · '),
      kmRemaining,
      hoursRemaining,
      daysToInspection,
      blocksRouting: !isVehicleEligibleForRouting(v),
    };
  });

  return {
    reminders,
    totalRepairExpenseUzs: actualRepairExpenseUzs + demoRepairExpenseUzs,
    actualRepairExpenseUzs,
    demoRepairExpenseUzs,
    vehiclesUnderMaintenanceCount: vehicles.filter(
      (v) => v.status === 'Tamirda' || v.status === 'Buzilgan'
    ).length,
    vehiclesDueSoonCount: reminders.filter((r) => r.severity === 'Yaqinlashmoqda').length,
    vehiclesOverdueCount: reminders.filter((r) => r.severity === 'MuddatiOtgan').length,
    methodologyDisclosureUz:
      'Eslatma: Texnik xizmat eslatmalari faqat tasdiqlangan masofa (km), moto-soat va texnik ko‘rik jadvallari (qoida asosida) bo‘yicha hisoblanadi. Yetarli tarixiy nosozlik statistikasi mavjud bo‘lmagani sababli sun’iy bashorat (predictive maintenance) aniqligi da’vo qilinmaydi.',
  };
}

export interface WeighbridgeSummary {
  totalTickets: number;
  actualTicketsCount: number;
  demoTicketsCount: number;
  totalNetActualKg: number;
  totalNetDemoKg: number;
  byFacility: Array<{
    facilityId: string;
    facilityName: string;
    ticketsCount: number;
    actualNetKg: number;
    demoNetKg: number;
  }>;
}

export function computeWeighbridgeSummary(state: AppState): WeighbridgeSummary {
  const tickets = state.weighbridgeTickets ?? [];
  const facilities = state.disposalFacilities ?? [];

  let actualTicketsCount = 0;
  let demoTicketsCount = 0;
  let totalNetActualKg = 0;
  let totalNetDemoKg = 0;

  for (const t of tickets) {
    if (t.source === 'DEMO') {
      demoTicketsCount += 1;
      totalNetDemoKg += t.netWeightKg;
    } else {
      actualTicketsCount += 1;
      totalNetActualKg += t.netWeightKg;
    }
  }

  const byFacility = facilities.map((f) => {
    const fTickets = tickets.filter((t) => t.facilityId === f.id);
    return {
      facilityId: f.id,
      facilityName: f.name,
      ticketsCount: fTickets.length,
      actualNetKg: fTickets
        .filter((t) => t.source !== 'DEMO')
        .reduce((s, t) => s + t.netWeightKg, 0),
      demoNetKg: fTickets
        .filter((t) => t.source === 'DEMO')
        .reduce((s, t) => s + t.netWeightKg, 0),
    };
  });

  return {
    totalTickets: tickets.length,
    actualTicketsCount,
    demoTicketsCount,
    totalNetActualKg,
    totalNetDemoKg,
    byFacility,
  };
}

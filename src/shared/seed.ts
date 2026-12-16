import type {
  AppState,
  BusinessAccount,
  BusinessContract,
  CollectionRequest,
  Complaint,
  DisposalFacility,
  Driver,
  EmissionsConfig,
  EnterpriseStaffMember,
  Household,
  Mahalla,
  NotificationItem,
  RoutePlan,
  SanitationCompany,
  ServicePointCategory,
  SpecialWasteOrder,
  Street,
  Tariff,
  TerritoryId,
  Vehicle,
  VehicleMaintenanceRecord,
  WeighbridgeTicket,
} from './types.ts';
import { DEFAULT_LEGAL_COMPLIANCE_CONFIG } from './compliance.ts';
import { generateHouseholdQrToken } from './enterprise.ts';

const FIRST_NAMES = [
  'Otabek', 'Dilnoza', 'Sardor', 'Madina', 'Jasur', 'Nilufar', 'Azizbek', 'Sevara',
  'Shoxrux', 'Zilola', 'Farrux', 'Malika', 'Rustam', 'Kamola', 'Sherzod', 'Gulnora',
  'Umidjon', 'Nodira', 'Timur', 'Shaxnoza', 'Behruz', 'Umida', 'Akmal', 'Feruza',
  'Doston', 'Lola', 'Sanjar', 'Barno', 'Murod', 'Mohira',
];

const LAST_NAMES = [
  'Karimov', 'Rahimova', 'Tursunov', 'Yusupova', 'Abdullayev', 'Nazarova', 'Xasanov',
  'Mirzayeva', 'Usmonov', 'Sattorova', 'Qodirov', 'Alimova', 'Ismoilov', 'Zokirova',
  'Sobirov', 'Ergasheva', 'Mahmudov', 'Normatova', 'Raxmatov', 'Shukurova',
  'Olimov', 'Jorayeva', 'Haydarov', 'Saidova', 'Bozorov',
];

export const DEFAULT_EMISSIONS_CONFIG: EmissionsConfig = {
  dieselKgCo2PerLiter: 2.68,
  dieselPriceUzsPerLiter: 12800,
  driverCostPerHourUzs: 45000,
  maintenanceCostPerKmUzs: 2400,
  baselineKgPerResidentPerDay: 0.95,
  factorReference: 'IPCC 2006 / DEFRA 2024 dizel yonilg‘isi emissiya omili (2.68 kg CO2 / L)',
};

export const DEFAULT_SANITATION_COMPANIES: SanitationCompany[] = [
  {
    id: 'cmp-chilonzor-maxsus',
    name: 'Chilonzor MaxsusTrans UK',
    district: 'Chilonzor tumani',
    licenseCode: 'TSH-SAN-014',
    slaTargetPercent: 95,
    contactPhone: '+998 71 277 40 10',
    subscriptionPlan: 'Korporativ',
    monthlySaasFeeUzs: 12500000,
    commercialFeePerSpecialOrderPercent: 8,
    active: true,
    source: 'DEMO',
  },
  {
    id: 'cmp-yunusobod-eko',
    name: 'Yunusobod Ekoservis MChJ',
    district: 'Yunusobod tumani',
    licenseCode: 'TSH-SAN-029',
    slaTargetPercent: 94,
    contactPhone: '+998 71 224 88 20',
    subscriptionPlan: 'Standart',
    monthlySaasFeeUzs: 6500000,
    commercialFeePerSpecialOrderPercent: 8,
    active: true,
    source: 'DEMO',
  },
];

export const DEFAULT_DISPOSAL_FACILITIES: DisposalFacility[] = [
  {
    id: 'fac-toshkent-markaziy',
    name: 'Toshkent Maxsustrans markaziy poligoni',
    district: 'Ohangaron yo‘nalishi',
    licenseCode: 'POL-TSH-001',
    weighbridgeModel: 'CAS RW-60T Elektron tarozi',
    authorized: true,
    dailyCapacityTons: 450,
    source: 'DEMO',
  },
  {
    id: 'fac-yunusobod-qayta',
    name: 'Yunusobod qayta yuklash punkti',
    district: 'Yunusobod tumani',
    licenseCode: 'QYP-TSH-004',
    weighbridgeModel: 'Mettler Toledo VTS-40T',
    authorized: true,
    dailyCapacityTons: 180,
    source: 'DEMO',
  },
  {
    id: 'fac-yakkasaroy-stansiya',
    name: 'Yakkasaroy saralash va yuk tushirish stansiyasi',
    district: 'Yakkasaroy tumani',
    licenseCode: 'QYP-TSH-009',
    weighbridgeModel: 'CAS RW-40T Elektron tarozi',
    authorized: true,
    dailyCapacityTons: 140,
    source: 'DEMO',
  },
];

export const STREET_DEFAULT_COORDS: Record<string, Array<[number, number]>> = {
  'str-bunyodkor': [
    [41.2816, 69.2052],
    [41.2838, 69.2115],
    [41.2862, 69.2182],
  ],
  'str-qatortol': [
    [41.2764, 69.2088],
    [41.2788, 69.2160],
    [41.2809, 69.2225],
  ],
  'str-amir-temur': [
    [41.3635, 69.2865],
    [41.3665, 69.2928],
    [41.3694, 69.2990],
  ],
  'str-bogishamol': [
    [41.3568, 69.2905],
    [41.3596, 69.2974],
    [41.3622, 69.3046],
  ],
};

function addHoursIso(baseMs: number, hours: number): string {
  return new Date(baseMs + hours * 3600 * 1000).toISOString();
}

function addDaysDate(baseMs: number, days: number): string {
  return new Date(baseMs + days * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

function interpolateAlongPolyline(
  coords: Array<[number, number]>,
  fraction: number
): [number, number] {
  if (coords.length === 0) return [41.3111, 69.2797];
  if (coords.length === 1) return coords[0];
  const clamped = Math.max(0, Math.min(1, fraction));
  const scaled = clamped * (coords.length - 1);
  const idx = Math.min(coords.length - 2, Math.floor(scaled));
  const t = scaled - idx;
  const [lat1, lng1] = coords[idx];
  const [lat2, lng2] = coords[idx + 1];
  return [
    Number((lat1 + (lat2 - lat1) * t).toFixed(5)),
    Number((lng1 + (lng2 - lng1) * t).toFixed(5)),
  ];
}

export function createSeedState(sessionId: string, referenceTimeMs = Date.now()): AppState {
  const nowIso = new Date(referenceTimeMs).toISOString();

  const sanitationCompanies: SanitationCompany[] = DEFAULT_SANITATION_COMPANIES.map((c) => ({ ...c }));

  const mahallas: Mahalla[] = [
    {
      id: 'mah-chilonzor-7',
      name: 'Chilonzor-7 MFY',
      district: 'Chilonzor tumani',
      city: 'Toshkent',
      scheduleDays: 'Dushanba, Chorshanba, Juma',
      sanitationCompanyId: 'cmp-chilonzor-maxsus',
      defaultServiceCategory: 'shahar_xonadon',
      localScheduleIntervalDays: 2, // Locally approved 2-day schedule (stricter than 3-day legal max)
      centerLat: 41.2814,
      centerLng: 69.2138,
      coordinateSource: 'SINTETIK_DEMO',
      source: 'DEMO',
    },
    {
      id: 'mah-yunusobod-4',
      name: 'Yunusobod-4 MFY',
      district: 'Yunusobod tumani',
      city: 'Toshkent',
      scheduleDays: 'Seshanba, Payshanba, Shanba',
      sanitationCompanyId: 'cmp-yunusobod-eko',
      defaultServiceCategory: 'shahar_xonadon',
      localScheduleIntervalDays: null,
      centerLat: 41.3632,
      centerLng: 69.2952,
      coordinateSource: 'SINTETIK_DEMO',
      source: 'DEMO',
    },
  ];

  const streets: Street[] = [
    {
      id: 'str-bunyodkor',
      mahallaId: 'mah-chilonzor-7',
      name: 'Bunyodkor ko‘chasi',
      distanceFromDepotKm: 6.4,
      collectionFrequencyPerWeek: 3,
      coordinates: STREET_DEFAULT_COORDS['str-bunyodkor'],
      coordinateSource: 'SINTETIK_DEMO',
      source: 'DEMO',
    },
    {
      id: 'str-qatortol',
      mahallaId: 'mah-chilonzor-7',
      name: 'Qatortol ko‘chasi',
      distanceFromDepotKm: 7.2,
      collectionFrequencyPerWeek: 3,
      coordinates: STREET_DEFAULT_COORDS['str-qatortol'],
      coordinateSource: 'SINTETIK_DEMO',
      source: 'DEMO',
    },
    {
      id: 'str-amir-temur',
      mahallaId: 'mah-yunusobod-4',
      name: 'Amir Temur tor ko‘chasi',
      distanceFromDepotKm: 11.8,
      collectionFrequencyPerWeek: 3,
      coordinates: STREET_DEFAULT_COORDS['str-amir-temur'],
      coordinateSource: 'SINTETIK_DEMO',
      source: 'DEMO',
    },
    {
      id: 'str-bogishamol',
      mahallaId: 'mah-yunusobod-4',
      name: 'Bog‘ishamol ko‘chasi',
      distanceFromDepotKm: 12.6,
      collectionFrequencyPerWeek: 2,
      coordinates: STREET_DEFAULT_COORDS['str-bogishamol'],
      coordinateSource: 'SINTETIK_DEMO',
      source: 'DEMO',
    },
  ];

  // Exactly 75 households per street = 300 households total
  const households: Household[] = [];
  const streetPrefixes: Record<string, string> = {
    'str-bunyodkor': 'CH-BN',
    'str-qatortol': 'CH-QT',
    'str-amir-temur': 'YN-AT',
    'str-bogishamol': 'YN-BG',
  };

  streets.forEach((street, sIdx) => {
    for (let i = 1; i <= 75; i++) {
      const idx = sIdx * 75 + i;
      const lastName = LAST_NAMES[(idx * 3) % LAST_NAMES.length];
      const firstName = FIRST_NAMES[(idx * 5) % FIRST_NAMES.length];
      const prefix = streetPrefixes[street.id];
      const padded = String(i).padStart(3, '0');
      const phoneSuffix = String(1000000 + idx * 7919).slice(-7);

      // Bunyodkor street has 68 households due today averaging ~56 kg (~3,808 kg > 3,200 kg capacity)
      // so the AI Dispatcher immediately demonstrates automatic street splitting into 2 feasible trips!
      const isBunyodkorDue = street.id === 'str-bunyodkor' && i <= 68;
      const isQatortolDue = street.id === 'str-qatortol' && i <= 14;
      const isAmirTemurDue = street.id === 'str-amir-temur' && i <= 12;
      const isBogishamolDue = street.id === 'str-bogishamol' && i <= 8;

      const residentCount = 3 + ((idx * 3) % 5); // 3..7 residents per household

      const avgWasteKg =
        street.id === 'str-bunyodkor'
          ? 52 + ((i * 7) % 14) // 52..65 kg
          : 38 + ((i * 5) % 24); // 38..61 kg

      const requiresPickup =
        isBunyodkorDue || isQatortolDue || isAmirTemurDue || isBogishamolDue;

      // Make 3 early Bunyodkor households slightly overdue (-2h) to demonstrate overdue detection & purple/red map status
      const deadlineHours =
        street.id === 'str-bunyodkor' && i <= 3
          ? -2 - (i % 2)
          : isBunyodkorDue
            ? 4 + (i % 6)
            : isQatortolDue
              ? 7 + (i % 5)
              : isAmirTemurDue
                ? 10 + (i % 8)
                : isBogishamolDue
                  ? 14 + (i % 6)
                  : 48 + (i % 24);

      const alreadyServedDemo = !requiresPickup && i <= 50;
      const [lat, lng] = interpolateAlongPolyline(street.coordinates, (i - 1) / 74);
      const hhId = `hh-${street.id}-${padded}`;
      const hhCode = `${prefix}-${padded}`;

      // Assign realistic service categories matching Resolution 95 / 648
      let serviceCategory: ServicePointCategory = 'shahar_xonadon';
      if (i === 1 && (street.id === 'str-bunyodkor' || street.id === 'str-amir-temur')) {
        serviceCategory = 'shahar_punkt'; // Urban collection point (daily)
      } else if (street.id === 'str-bogishamol' && i >= 70) {
        serviceCategory = i === 75 ? 'boshqa_punkt' : 'boshqa_xonadon';
      }

      const localScheduleIntervalDays =
        street.id === 'str-bunyodkor' && serviceCategory === 'shahar_xonadon' ? 2 : null;

      households.push({
        id: hhId,
        code: hhCode,
        qrToken: generateHouseholdQrToken(hhCode, hhId),
        mahallaId: street.mahallaId,
        streetId: street.id,
        houseNumber: i,
        ownerName: `${lastName} ${firstName}`,
        phone: `+998 90 ${phoneSuffix.slice(0, 3)} ${phoneSuffix.slice(3, 5)} ${phoneSuffix.slice(5)}`,
        residentCount,
        avgWasteKg,
        serviceCategory,
        localScheduleIntervalDays,
        nextScheduledDate: requiresPickup ? addDaysDate(referenceTimeMs, 0) : addDaysDate(referenceTimeMs, 2),
        mandatoryDeadline: addHoursIso(referenceTimeMs, deadlineHours),
        lastCollectedAt: alreadyServedDemo
          ? addHoursIso(referenceTimeMs, -22)
          : street.id === 'str-bunyodkor'
            ? addHoursIso(referenceTimeMs, -86)
            : addHoursIso(referenceTimeMs, -64),
        lastConfirmedAt: alreadyServedDemo ? addHoursIso(referenceTimeMs, -20) : null,
        lastQrScannedAt: null,
        lastQrScannedByDriverId: null,
        requiresPickup,
        lat,
        lng,
        coordinateSource: 'SINTETIK_DEMO',
        source: 'DEMO',
      });
    }
  });

  const drivers: Driver[] = [
    {
      id: 'drv-alisher',
      fullName: 'Alisher Rustamov',
      phone: '+998 93 512 44 10',
      licenseCategory: 'C / CE',
      availability: 'Bosh',
      assignedVehicleId: 'veh-pilot-3200',
      source: 'DEMO',
    },
    {
      id: 'drv-bobur',
      fullName: 'Bobur Xolmatov',
      phone: '+998 94 618 22 05',
      licenseCategory: 'C',
      availability: 'Bosh',
      assignedVehicleId: 'veh-backup-3200',
      source: 'DEMO',
    },
    {
      id: 'drv-jamshid',
      fullName: 'Jamshid Qodirov',
      phone: '+998 97 704 88 31',
      licenseCategory: 'C / Maxsus',
      availability: 'Bosh',
      assignedVehicleId: 'veh-special-6500',
      source: 'DEMO',
    },
  ];

  const vehicles: Vehicle[] = [
    {
      id: 'veh-pilot-3200',
      plateNumber: '01 A 320 OK',
      model: 'Isuzu NPR 75L (Pilot)',
      type: 'Maishiy',
      capacityKg: 3200,
      currentLoadKg: 0,
      fuelConsumptionPer100Km: 18.5,
      status: 'Faol',
      assignedMahallaIds: ['mah-chilonzor-7', 'mah-yunusobod-4'],
      sanitationCompanyId: 'cmp-chilonzor-maxsus',
      driverId: 'drv-alisher',
      isFull: false,
      totalUnloadedKg: 5940,
      mileageKm: 44420,
      workingHours: 1475,
      lastInspectionDate: addDaysDate(referenceTimeMs, -150),
      nextInspectionDueDate: addDaysDate(referenceTimeMs, 30),
      nextServiceMileageKm: 45000,
      maintenanceIntervalKm: 10000,
      maintenanceIntervalHours: 250,
      lastServiceWorkingHours: 1250,
      source: 'DEMO',
    },
    {
      id: 'veh-backup-3200',
      plateNumber: '01 B 450 OK',
      model: 'MAN TGL 12.220 (Zaxira)',
      type: 'Maishiy',
      capacityKg: 3200,
      currentLoadKg: 0,
      fuelConsumptionPer100Km: 20.2,
      status: 'Zaxira',
      assignedMahallaIds: ['mah-chilonzor-7', 'mah-yunusobod-4'],
      sanitationCompanyId: 'cmp-yunusobod-eko',
      driverId: 'drv-bobur',
      isFull: false,
      totalUnloadedKg: 2650,
      mileageKm: 61200,
      workingHours: 1890,
      lastInspectionDate: addDaysDate(referenceTimeMs, -170),
      nextInspectionDueDate: addDaysDate(referenceTimeMs, 10),
      nextServiceMileageKm: 65000,
      maintenanceIntervalKm: 10000,
      maintenanceIntervalHours: 250,
      lastServiceWorkingHours: 1700,
      source: 'DEMO',
    },
    {
      id: 'veh-special-6500',
      plateNumber: '01 C 880 OK',
      model: 'KamAZ 53605 Maxsus',
      type: 'Maxsus',
      capacityKg: 6500,
      currentLoadKg: 0,
      fuelConsumptionPer100Km: 28.0,
      status: 'Faol',
      assignedMahallaIds: ['mah-chilonzor-7', 'mah-yunusobod-4'],
      sanitationCompanyId: 'cmp-chilonzor-maxsus',
      driverId: 'drv-jamshid',
      isFull: false,
      totalUnloadedKg: 4800,
      mileageKm: 32850,
      workingHours: 1120,
      lastInspectionDate: addDaysDate(referenceTimeMs, -90),
      nextInspectionDueDate: addDaysDate(referenceTimeMs, 90),
      nextServiceMileageKm: 40000,
      maintenanceIntervalKm: 10000,
      maintenanceIntervalHours: 300,
      lastServiceWorkingHours: 900,
      source: 'DEMO',
    },
  ];

  const maintenanceRecords: VehicleMaintenanceRecord[] = [
    {
      id: 'mnt-demo-01',
      vehicleId: 'veh-pilot-3200',
      date: addDaysDate(referenceTimeMs, -42),
      type: 'RejaliTO',
      description: 'Moylarni almashtirish, havo va yonilg‘i filtrlari, gidravlik shlang tekshiruvi (DEMO)',
      costUzs: 1850000,
      mileageAtServiceKm: 35000,
      workingHoursAtService: 1250,
      performedBy: 'Toshkent Isuzu Servis',
      completed: true,
      source: 'DEMO',
    },
    {
      id: 'mnt-demo-02',
      vehicleId: 'veh-backup-3200',
      date: addDaysDate(referenceTimeMs, -28),
      type: 'ShinaGidravlika',
      description: 'Orqa o‘q shinalarini balanslash va press silindri muhrini almashtirish (DEMO)',
      costUzs: 2420000,
      mileageAtServiceKm: 55000,
      workingHoursAtService: 1700,
      performedBy: 'MAN Markaziy Ustaxona',
      completed: true,
      source: 'DEMO',
    },
  ];

  const disposalFacilities: DisposalFacility[] = DEFAULT_DISPOSAL_FACILITIES.map((f) => ({ ...f }));

  const weighbridgeTickets: WeighbridgeTicket[] = [
    {
      id: 'wbt-demo-01',
      receiptNumber: 'WB-2026-0001',
      facilityId: 'fac-toshkent-markaziy',
      facilityName: 'Toshkent Maxsustrans markaziy poligoni',
      vehicleId: 'veh-pilot-3200',
      vehiclePlate: '01 A 320 OK',
      routeId: 'rt-demo-hist-01',
      routeCode: 'OK-2026-001',
      driverId: 'drv-alisher',
      grossWeightKg: 8130,
      tareWeightKg: 5200,
      netWeightKg: 2930,
      operatorName: 'S. Murodov (Poligon operatori)',
      timestamp: addHoursIso(referenceTimeMs, -26.5),
      notes: 'Tarixiy DEMO tarozi kvitansiyasi',
      source: 'DEMO',
    },
    {
      id: 'wbt-demo-02',
      receiptNumber: 'WB-2026-0002',
      facilityId: 'fac-yunusobod-qayta',
      facilityName: 'Yunusobod qayta yuklash punkti',
      vehicleId: 'veh-backup-3200',
      vehiclePlate: '01 B 450 OK',
      routeId: 'rt-demo-hist-02',
      routeCode: 'OK-2026-002',
      driverId: 'drv-bobur',
      grossWeightKg: 8250,
      tareWeightKg: 5600,
      netWeightKg: 2650,
      operatorName: 'D. Islomov (Yuk tushirish operatori)',
      timestamp: addHoursIso(referenceTimeMs, -22.5),
      notes: 'Tarixiy DEMO tarozi kvitansiyasi',
      source: 'DEMO',
    },
  ];

  const enterpriseStaff: EnterpriseStaffMember[] = [
    {
      id: 'stf-demo-01',
      companyId: 'cmp-chilonzor-maxsus',
      fullName: 'Shavkat Yo‘ldoshev',
      contact: 'sh.yoldoshev@chilonzor-maxsus.uz',
      role: 'TashkilotAdmini',
      status: 'Faol',
      inviteCode: 'OK-INV-CH01',
      invitedAt: addHoursIso(referenceTimeMs, -720),
      source: 'DEMO',
    },
    {
      id: 'stf-demo-02',
      companyId: 'cmp-chilonzor-maxsus',
      fullName: 'Nargiza Karimova',
      contact: 'n.karimova@chilonzor-maxsus.uz',
      role: 'Dispetcher',
      status: 'Faol',
      inviteCode: 'OK-INV-CH02',
      invitedAt: addHoursIso(referenceTimeMs, -480),
      source: 'DEMO',
    },
    {
      id: 'stf-demo-03',
      companyId: 'cmp-yunusobod-eko',
      fullName: 'Rustam Alimov',
      contact: 'r.alimov@yunusobod-eko.uz',
      role: 'TashkilotAdmini',
      status: 'Faol',
      inviteCode: 'OK-INV-YN01',
      invitedAt: addHoursIso(referenceTimeMs, -600),
      source: 'DEMO',
    },
  ];

  // Explicit initial resident requests
  const requests: CollectionRequest[] = [
    {
      id: 'req-demo-01',
      householdId: 'hh-str-bunyodkor-001',
      mahallaId: 'mah-chilonzor-7',
      streetId: 'str-bunyodkor',
      estimatedKg: 65,
      quantityLabel: '3–4 qop (65 kg)',
      notes: 'Darvoza oldida alohida qoplarda tayyorlab qo‘yilgan.',
      status: 'Kutilmoqda',
      mandatoryDeadline: addHoursIso(referenceTimeMs, -1.5),
      createdAt: addHoursIso(referenceTimeMs, -8),
      source: 'DEMO',
    },
    {
      id: 'req-demo-02',
      householdId: 'hh-str-qatortol-005',
      mahallaId: 'mah-chilonzor-7',
      streetId: 'str-qatortol',
      estimatedKg: 90,
      quantityLabel: 'Katta hajm (90 kg)',
      notes: 'Hovli tozalashdan keyin maishiy chiqindilar yig‘ilgan.',
      status: 'Kutilmoqda',
      mandatoryDeadline: addHoursIso(referenceTimeMs, 5),
      createdAt: addHoursIso(referenceTimeMs, -1.5),
      source: 'DEMO',
    },
    {
      id: 'req-demo-03',
      householdId: 'hh-str-amir-temur-003',
      mahallaId: 'mah-yunusobod-4',
      streetId: 'str-amir-temur',
      estimatedKg: 55,
      quantityLabel: '2–3 qop (55 kg)',
      notes: 'Ertalab soat 09:00 dan keyin olib ketilishi qulay.',
      status: 'Kutilmoqda',
      mandatoryDeadline: addHoursIso(referenceTimeMs, 6),
      createdAt: addHoursIso(referenceTimeMs, -1),
      source: 'DEMO',
    },
  ];

  const complaints: Complaint[] = [
    {
      id: 'cmp-demo-01',
      householdId: 'hh-str-qatortol-012',
      category: 'Grafikdan kechikish',
      description: 'O‘tgan hafta juma kuni kechki soat 19:00 gacha mashina kelishi biroz kechikdi.',
      status: 'KoribChiqilmoqda',
      createdAt: addHoursIso(referenceTimeMs, -20),
      source: 'DEMO',
    },
  ];

  const businesses: BusinessAccount[] = [
    {
      id: 'biz-baraka-non',
      legalType: 'YATT',
      name: 'Baraka Non YATT',
      stir: '309412855',
      contactName: 'Muzaffar Qosimov',
      phone: '+998 91 204 55 19',
      mahallaId: 'mah-chilonzor-7',
      streetId: 'str-qatortol',
      address: 'Chilonzor-7 MFY, Qatortol ko‘chasi, 14-A',
      createdAt: addHoursIso(referenceTimeMs, -240),
      source: 'DEMO',
    },
    {
      id: 'biz-yunusobod-savdo',
      legalType: 'MChJ',
      name: 'Yunusobod Savdo Markazi MChJ',
      stir: '207845190',
      contactName: 'Dilshod Mamatov',
      phone: '+998 90 998 31 40',
      mahallaId: 'mah-yunusobod-4',
      streetId: 'str-amir-temur',
      address: 'Yunusobod-4 MFY, Amir Temur tor ko‘chasi, 8-bino',
      createdAt: addHoursIso(referenceTimeMs, -480),
      source: 'DEMO',
    },
  ];

  const contracts: BusinessContract[] = [
    {
      id: 'cnt-baraka-01',
      businessId: 'biz-baraka-non',
      serviceFrequency: 'HarKuni',
      estimatedPickupKg: 140,
      monthlyTariffUzs: 850000,
      status: 'Faol',
      nextMandatoryDeadline: addHoursIso(referenceTimeMs, 4),
      lastCollectedAt: addHoursIso(referenceTimeMs, -24),
      requiresPickup: true,
      createdAt: addHoursIso(referenceTimeMs, -200),
      activatedAt: addHoursIso(referenceTimeMs, -196),
      source: 'DEMO',
    },
    {
      id: 'cnt-yunusobod-01',
      businessId: 'biz-yunusobod-savdo',
      serviceFrequency: 'Haftada3Marta',
      estimatedPickupKg: 280,
      monthlyTariffUzs: 1650000,
      status: 'Faol',
      nextMandatoryDeadline: addHoursIso(referenceTimeMs, 8),
      lastCollectedAt: addHoursIso(referenceTimeMs, -48),
      requiresPickup: true,
      createdAt: addHoursIso(referenceTimeMs, -450),
      activatedAt: addHoursIso(referenceTimeMs, -440),
      source: 'DEMO',
    },
  ];

  const specialOrders: SpecialWasteOrder[] = [
    {
      id: 'spc-demo-01',
      requesterType: 'Aholi',
      requesterId: households[0].id,
      requesterName: households[0].ownerName,
      address: 'Chilonzor-7 MFY, Bunyodkor ko‘chasi, 1-uy',
      mahallaId: 'mah-chilonzor-7',
      wasteType: 'Qurilish',
      description: 'Xona ta’miridan chiqqan 25 qop g‘isht va suvoq qoldiqlari.',
      estimatedKg: 1150,
      quotedPriceUzs: 420000,
      quoteNote: 'KamAZ 53605 Maxsus texnika va yuklash xizmati narxi.',
      status: 'NarxTaklifQilindi',
      createdAt: addHoursIso(referenceTimeMs, -6),
      confirmedByCustomerAt: null,
      source: 'DEMO',
    },
    {
      id: 'spc-demo-02',
      requesterType: 'Biznes',
      requesterId: 'biz-yunusobod-savdo',
      requesterName: 'Yunusobod Savdo Markazi MChJ',
      address: 'Yunusobod-4 MFY, Amir Temur tor ko‘chasi, 8-bino',
      mahallaId: 'mah-yunusobod-4',
      wasteType: 'YirikGabarit',
      description: 'Eski savdo javonlari va yog‘och palletlar (yirik gabaritli chiqindi).',
      estimatedKg: 1800,
      status: 'Yangi',
      createdAt: addHoursIso(referenceTimeMs, -3),
      confirmedByCustomerAt: null,
      source: 'DEMO',
    },
  ];

  const tariffs: Tariff[] = [
    {
      id: 'trf-aholi-oylik',
      code: 'AH-01',
      title: 'Aholi oylik abonent to‘lovi (1 xonadon)',
      category: 'Aholi',
      unitLabel: 'so‘m / oy',
      priceUzs: 28000,
      active: true,
    },
    {
      id: 'trf-biznes-yatt',
      code: 'BZ-YATT',
      title: 'YATT muntazam xizmat ko‘rsatish',
      category: 'Biznes',
      unitLabel: 'so‘m / oy',
      priceUzs: 850000,
      active: true,
    },
    {
      id: 'trf-biznes-mchj',
      code: 'BZ-MCHJ',
      title: 'MChJ tijorat chiqindilari shartnomasi',
      category: 'Biznes',
      unitLabel: 'so‘m / oy',
      priceUzs: 1650000,
      active: true,
    },
    {
      id: 'trf-maxsus-qurilish',
      code: 'MX-QUR',
      title: 'Qurilish chiqindilarini olib ketish (1 tonnagacha)',
      category: 'Maxsus',
      unitLabel: 'so‘m / tonna',
      priceUzs: 360000,
      active: true,
    },
    {
      id: 'trf-maxsus-yirik',
      code: 'MX-YIR',
      title: 'Yirik gabaritli chiqindilar (mebel va texnika)',
      category: 'Maxsus',
      unitLabel: 'so‘m / reys',
      priceUzs: 310000,
      active: true,
    },
  ];

  // Historical completed DEMO trips so analytics starts with honest DEMO baseline records
  const routes: RoutePlan[] = [
    {
      id: 'rt-demo-hist-01',
      code: 'OK-2026-001',
      title: 'Qatortol va Bog‘ishamol rejali reysi (DEMO)',
      vehicleId: 'veh-pilot-3200',
      driverId: 'drv-alisher',
      mahallaIds: ['mah-chilonzor-7', 'mah-yunusobod-4'],
      streetNames: ['Qatortol ko‘chasi', 'Bog‘ishamol ko‘chasi'],
      stops: [
        {
          id: 'stp-demo-1',
          kind: 'xonadon',
          targetId: 'hh-str-qatortol-020',
          label: 'Qatortol ko‘chasi, 20-uy',
          address: 'Chilonzor-7 MFY, Qatortol ko‘chasi, 20-uy',
          mahallaId: 'mah-chilonzor-7',
          streetId: 'str-qatortol',
          streetName: 'Qatortol ko‘chasi',
          estimatedKg: 1480,
          actualKg: 1510,
          status: 'Olindi',
          mandatoryDeadline: addHoursIso(referenceTimeMs, -26),
          completedAt: addHoursIso(referenceTimeMs, -28),
          notes: '30 ta xonadon jamlama demo yozuvi',
        },
        {
          id: 'stp-demo-2',
          kind: 'xonadon',
          targetId: 'hh-str-bogishamol-020',
          label: 'Bog‘ishamol ko‘chasi, 20-uy',
          address: 'Yunusobod-4 MFY, Bog‘ishamol ko‘chasi, 20-uy',
          mahallaId: 'mah-yunusobod-4',
          streetId: 'str-bogishamol',
          streetName: 'Bog‘ishamol ko‘chasi',
          estimatedKg: 1390,
          actualKg: 1420,
          status: 'Olindi',
          mandatoryDeadline: addHoursIso(referenceTimeMs, -25),
          completedAt: addHoursIso(referenceTimeMs, -27),
          notes: '28 ta xonadon jamlama demo yozuvi',
        },
      ],
      totalEstimatedKg: 2870,
      totalActualKg: 2930,
      estimatedDistanceKm: 24.5,
      estimatedFuelL: 4.53,
      status: 'Yakunlangan',
      tripSequence: 1,
      splitGroupId: null,
      splitReason: null,
      requiresUnloadBeforeNextTrip: true,
      unloadEvents: [
        {
          id: 'unl-demo-1',
          timestamp: addHoursIso(referenceTimeMs, -26.5),
          unloadedKg: 2930,
          facilityName: 'Toshkent Maxsustrans markaziy poligoni',
          recordedByDriverId: 'drv-alisher',
          measurementType: 'HAQIQIY',
        },
      ],
      createdAt: addHoursIso(referenceTimeMs, -30),
      approvedAt: addHoursIso(referenceTimeMs, -29.5),
      startedAt: addHoursIso(referenceTimeMs, -29),
      completedAt: addHoursIso(referenceTimeMs, -26.5),
      aiRationale: 'Bitta 3 200 kg pilot mashina ikki mahallaning rejali sektorini sig‘imdan oshmasdan bajardi.',
      aiRiskAlerts: [],
      aiProvider: 'Deterministik',
      source: 'DEMO',
    },
    {
      id: 'rt-demo-hist-02',
      code: 'OK-2026-002',
      title: 'Amir Temur tor ko‘chasi kechki reysi (DEMO)',
      vehicleId: 'veh-backup-3200',
      driverId: 'drv-bobur',
      mahallaIds: ['mah-yunusobod-4'],
      streetNames: ['Amir Temur tor ko‘chasi'],
      stops: [
        {
          id: 'stp-demo-3',
          kind: 'xonadon',
          targetId: 'hh-str-amir-temur-025',
          label: 'Amir Temur tor ko‘chasi, 25-uy',
          address: 'Yunusobod-4 MFY, Amir Temur tor ko‘chasi, 25-uy',
          mahallaId: 'mah-yunusobod-4',
          streetId: 'str-amir-temur',
          streetName: 'Amir Temur tor ko‘chasi',
          estimatedKg: 2600,
          actualKg: 2650,
          status: 'Olindi',
          mandatoryDeadline: addHoursIso(referenceTimeMs, -22),
          completedAt: addHoursIso(referenceTimeMs, -23),
          notes: '45 ta xonadon jamlama demo yozuvi',
        },
      ],
      totalEstimatedKg: 2600,
      totalActualKg: 2650,
      estimatedDistanceKm: 19.2,
      estimatedFuelL: 3.88,
      status: 'Yakunlangan',
      tripSequence: 1,
      splitGroupId: null,
      splitReason: null,
      requiresUnloadBeforeNextTrip: false,
      unloadEvents: [
        {
          id: 'unl-demo-2',
          timestamp: addHoursIso(referenceTimeMs, -22.5),
          unloadedKg: 2650,
          facilityName: 'Yunusobod qayta yuklash punkti',
          recordedByDriverId: 'drv-bobur',
          measurementType: 'HAQIQIY',
        },
      ],
      createdAt: addHoursIso(referenceTimeMs, -26),
      approvedAt: addHoursIso(referenceTimeMs, -25.5),
      startedAt: addHoursIso(referenceTimeMs, -25),
      completedAt: addHoursIso(referenceTimeMs, -22.5),
      aiRationale: 'Zaxira mashina bilan Yunusobod-4 MFYdagi 45 ta xonadon xizmati yakunlandi.',
      aiRiskAlerts: [],
      aiProvider: 'Deterministik',
      source: 'DEMO',
    },
  ];

  const notifications: NotificationItem[] = [
    {
      id: 'ntf-demo-01',
      targetRole: 'aholi',
      householdId: 'hh-str-bunyodkor-001',
      title: 'Navbatdagi yig‘im jadvali',
      message: 'Chilonzor-7 MFY, Bunyodkor ko‘chasi bo‘yicha bugungi rejali yig‘im rejalashtirilmoqda.',
      createdAt: addHoursIso(referenceTimeMs, -1),
      read: false,
    },
    {
      id: 'ntf-demo-02',
      targetRole: 'dispetcher',
      title: 'Sig‘im ogohlantirishi',
      message: 'Bunyodkor ko‘chasidagi jami majburiyat 3 200 kg pilot sig‘imidan oshgan. Aqlli rejalashtirish ko‘chani bosqichli reyslarga ajratadi.',
      createdAt: addHoursIso(referenceTimeMs, -0.5),
      read: false,
    },
  ];

  return {
    sessionId,
    territoryId: 'toshkent',
    createdAt: nowIso,
    updatedAt: nowIso,
    legalComplianceConfig: {
      ...DEFAULT_LEGAL_COMPLIANCE_CONFIG,
      maxDaysByCategory: { ...DEFAULT_LEGAL_COMPLIANCE_CONFIG.maxDaysByCategory },
    },
    sanitationCompanies,
    enterpriseStaff,
    emissionsConfig: { ...DEFAULT_EMISSIONS_CONFIG },
    mahallas,
    streets,
    households,
    vehicles,
    maintenanceRecords,
    drivers,
    driverTelemetry: {},
    disposalFacilities,
    weighbridgeTickets,
    requests,
    complaints,
    disputes: [],
    auditLogs: [
      {
        id: 'aud-seed-01',
        timestamp: nowIso,
        actorRole: 'tizim',
        action: 'SESSION_INIT',
        entityType: 'hudud',
        entityId: 'toshkent',
        summaryUz:
          'Toshkent sintetik DEMO sessiyasi yaratildi (2 mahalla, 4 ko‘cha, 300 xonadon). Haqiqiy mijoz ma’lumotlari yo‘q.',
      },
    ],
    pilotInterviews: [],
    notifications,
    routes,
    urgentQueue: [],
    businesses,
    contracts,
    specialOrders,
    tariffs,
    lastAiSummary: null,
    copilotHistory: [],
    processedIdempotencyKeys: {},
    govSyncAudit: [],
  };
}

/**
 * Optional customizable Jizzakh pilot territory scenario (100% synthetic DEMO dataset).
 * Never claims official partnership with any Jizzakh organization unless verified.
 */
export function createJizzakhSeedState(
  sessionId: string,
  referenceTimeMs = Date.now()
): AppState {
  const base = createSeedState(sessionId, referenceTimeMs);
  const nowIso = new Date(referenceTimeMs).toISOString();
  const addHrs = (h: number) => new Date(referenceTimeMs + h * 3600 * 1000).toISOString();

  const sanitationCompanies: SanitationCompany[] = [
    {
      id: 'cmp-jizzax-pilot-demo',
      name: 'Jizzax Pilot Sanitar Operator (SINTETIK DEMO)',
      district: 'Jizzax shahri',
      licenseCode: 'JZX-DEMO-001',
      slaTargetPercent: 95,
      contactPhone: '+998 72 000 00 01 (DEMO)',
      subscriptionPlan: 'Pilot',
      monthlySaasFeeUzs: 4500000,
      commercialFeePerSpecialOrderPercent: 7,
      active: true,
      source: 'DEMO',
    },
  ];

  const mahallas: Mahalla[] = [
    {
      id: 'mah-jizzax-zilol',
      name: 'Zilol MFY (Jizzax DEMO)',
      district: 'Jizzax shahri',
      city: 'Jizzax',
      scheduleDays: 'Dushanba, Chorshanba, Juma',
      sanitationCompanyId: 'cmp-jizzax-pilot-demo',
      defaultServiceCategory: 'shahar_xonadon',
      localScheduleIntervalDays: 2,
      centerLat: 40.1215,
      centerLng: 67.8442,
      coordinateSource: 'SINTETIK_DEMO',
      source: 'DEMO',
    },
    {
      id: 'mah-jizzax-shodlik',
      name: 'Shodlik MFY (Jizzax DEMO)',
      district: 'Jizzax shahri',
      city: 'Jizzax',
      scheduleDays: 'Seshanba, Payshanba, Shanba',
      sanitationCompanyId: 'cmp-jizzax-pilot-demo',
      defaultServiceCategory: 'shahar_xonadon',
      localScheduleIntervalDays: null,
      centerLat: 40.1092,
      centerLng: 67.8318,
      coordinateSource: 'SINTETIK_DEMO',
      source: 'DEMO',
    },
  ];

  const streets: Street[] = [
    {
      id: 'str-jzx-sharof',
      mahallaId: 'mah-jizzax-zilol',
      name: 'Sh. Rashidov ko‘chasi (Jizzax DEMO)',
      distanceFromDepotKm: 6.4,
      collectionFrequencyPerWeek: 3,
      coordinates: [
        [40.119, 67.839],
        [40.123, 67.847],
        [40.126, 67.854],
      ],
      coordinateSource: 'SINTETIK_DEMO',
      source: 'DEMO',
    },
    {
      id: 'str-jzx-mustaqillik',
      mahallaId: 'mah-jizzax-zilol',
      name: 'Mustaqillik shoh ko‘chasi (Jizzax DEMO)',
      distanceFromDepotKm: 7.2,
      collectionFrequencyPerWeek: 3,
      coordinates: [
        [40.115, 67.842],
        [40.118, 67.851],
        [40.121, 67.859],
      ],
      coordinateSource: 'SINTETIK_DEMO',
      source: 'DEMO',
    },
    {
      id: 'str-jzx-navoiy',
      mahallaId: 'mah-jizzax-shodlik',
      name: 'A. Navoiy ko‘chasi (Jizzax DEMO)',
      distanceFromDepotKm: 8.8,
      collectionFrequencyPerWeek: 3,
      coordinates: [
        [40.106, 67.826],
        [40.11, 67.833],
        [40.113, 67.84],
      ],
      coordinateSource: 'SINTETIK_DEMO',
      source: 'DEMO',
    },
    {
      id: 'str-jzx-qaliyo',
      mahallaId: 'mah-jizzax-shodlik',
      name: 'Qaliyo yo‘li (Jizzax DEMO)',
      distanceFromDepotKm: 10.5,
      collectionFrequencyPerWeek: 2,
      coordinates: [
        [40.101, 67.822],
        [40.105, 67.83],
        [40.108, 67.837],
      ],
      coordinateSource: 'SINTETIK_DEMO',
      source: 'DEMO',
    },
  ];

  // Build 180 synthetic households (45 per street; Sh. Rashidov exceeds 3,200 kg to exercise splitting)
  const households: Household[] = [];
  streets.forEach((st, sIdx) => {
    for (let i = 1; i <= 45; i++) {
      const code = `JZX-${sIdx + 1}-${String(i).padStart(3, '0')}`;
      const id = `hh-${st.id}-${String(i).padStart(3, '0')}`;
      const firstName = FIRST_NAMES[(sIdx * 11 + i) % FIRST_NAMES.length];
      const lastName = LAST_NAMES[(sIdx * 7 + i * 2) % LAST_NAMES.length];
      const isOversizedStreet = st.id === 'str-jzx-sharof';
      const avgWasteKg = isOversizedStreet ? 78 + (i % 15) : 48 + (i % 16);
      const requiresPickup = isOversizedStreet ? i <= 44 : i <= 18;
      const isOverdue = isOversizedStreet && i <= 12;
      const serviceCategory: ServicePointCategory =
        i % 15 === 0 ? 'shahar_punkt' : st.id === 'str-jzx-qaliyo' ? 'boshqa_xonadon' : 'shahar_xonadon';
      const frac = i / 46;
      const startPt = st.coordinates[0];
      const endPt = st.coordinates[st.coordinates.length - 1];

      households.push({
        id,
        code,
        qrToken: generateHouseholdQrToken(code, id),
        mahallaId: st.mahallaId,
        streetId: st.id,
        houseNumber: i,
        ownerName: `${lastName} ${firstName}`,
        phone: `+998 91 ${String(200 + sIdx * 10 + (i % 9)).padStart(3, '0')} ${String((i * 13) % 99).padStart(2, '0')} ${String((i * 7) % 99).padStart(2, '0')}`,
        residentCount: 3 + (i % 4),
        avgWasteKg,
        serviceCategory,
        localScheduleIntervalDays: st.mahallaId === 'mah-jizzax-zilol' ? 2 : null,
        nextScheduledDate: new Date(referenceTimeMs).toISOString().slice(0, 10),
        mandatoryDeadline: isOverdue ? addHrs(-6 - (i % 8)) : requiresPickup ? addHrs(8 + (i % 12)) : addHrs(48),
        lastCollectedAt: isOverdue ? addHrs(-80) : addHrs(-30),
        lastConfirmedAt: isOverdue ? addHrs(-80) : addHrs(-30),
        requiresPickup,
        lat: Number((startPt[0] + (endPt[0] - startPt[0]) * frac).toFixed(5)),
        lng: Number((startPt[1] + (endPt[1] - startPt[1]) * frac).toFixed(5)),
        coordinateSource: 'SINTETIK_DEMO',
        source: 'DEMO',
      });
    }
  });

  const drivers: Driver[] = [
    {
      id: 'drv-jzx-1',
      fullName: 'Dilshod Ergashev (DEMO)',
      phone: '+998 91 501 11 01',
      licenseCategory: 'C',
      availability: 'Bosh',
      assignedVehicleId: 'veh-jzx-pilot',
      sanitationCompanyId: 'cmp-jizzax-pilot-demo',
      source: 'DEMO',
    },
    {
      id: 'drv-jzx-2',
      fullName: 'Farhod Xolboyev (DEMO)',
      phone: '+998 91 501 11 02',
      licenseCategory: 'C',
      availability: 'Bosh',
      assignedVehicleId: 'veh-jzx-backup',
      sanitationCompanyId: 'cmp-jizzax-pilot-demo',
      source: 'DEMO',
    },
    {
      id: 'drv-jzx-3',
      fullName: 'Olimjon Jo‘rayev (DEMO)',
      phone: '+998 91 501 11 03',
      licenseCategory: 'CE',
      availability: 'Bosh',
      assignedVehicleId: 'veh-jzx-special',
      sanitationCompanyId: 'cmp-jizzax-pilot-demo',
      source: 'DEMO',
    },
  ];

  const vehicles: Vehicle[] = [
    {
      id: 'veh-jzx-pilot',
      plateNumber: '25 A 320 OK',
      model: 'Isuzu NPR 75L (Jizzax Pilot DEMO)',
      type: 'Maishiy',
      capacityKg: 3200,
      currentLoadKg: 0,
      fuelConsumptionPer100Km: 18.5,
      status: 'Faol',
      assignedMahallaIds: ['mah-jizzax-zilol', 'mah-jizzax-shodlik'],
      sanitationCompanyId: 'cmp-jizzax-pilot-demo',
      driverId: 'drv-jzx-1',
      isFull: false,
      totalUnloadedKg: 6400,
      mileageKm: 31200,
      workingHours: 1120,
      lastInspectionDate: addHrs(-24 * 60).slice(0, 10),
      nextInspectionDueDate: addHrs(24 * 90).slice(0, 10),
      nextServiceMileageKm: 35000,
      maintenanceIntervalKm: 10000,
      maintenanceIntervalHours: 250,
      lastServiceWorkingHours: 980,
      source: 'DEMO',
    },
    {
      id: 'veh-jzx-backup',
      plateNumber: '25 B 410 OK',
      model: 'MAN TGL 12.220 (Jizzax Zaxira DEMO)',
      type: 'Maishiy',
      capacityKg: 3200,
      currentLoadKg: 0,
      fuelConsumptionPer100Km: 19.8,
      status: 'Zaxira',
      assignedMahallaIds: ['mah-jizzax-zilol', 'mah-jizzax-shodlik'],
      sanitationCompanyId: 'cmp-jizzax-pilot-demo',
      driverId: 'drv-jzx-2',
      isFull: false,
      totalUnloadedKg: 3100,
      mileageKm: 44100,
      workingHours: 1490,
      lastInspectionDate: addHrs(-24 * 40).slice(0, 10),
      nextInspectionDueDate: addHrs(24 * 120).slice(0, 10),
      nextServiceMileageKm: 50000,
      maintenanceIntervalKm: 10000,
      maintenanceIntervalHours: 250,
      lastServiceWorkingHours: 1360,
      source: 'DEMO',
    },
    {
      id: 'veh-jzx-special',
      plateNumber: '25 C 770 OK',
      model: 'KamAZ 53605 Maxsus (Jizzax DEMO)',
      type: 'Maxsus',
      capacityKg: 6500,
      currentLoadKg: 0,
      fuelConsumptionPer100Km: 28.0,
      status: 'Faol',
      assignedMahallaIds: ['mah-jizzax-zilol', 'mah-jizzax-shodlik'],
      sanitationCompanyId: 'cmp-jizzax-pilot-demo',
      driverId: 'drv-jzx-3',
      isFull: false,
      totalUnloadedKg: 11200,
      mileageKm: 52800,
      workingHours: 1840,
      lastInspectionDate: addHrs(-24 * 35).slice(0, 10),
      nextInspectionDueDate: addHrs(24 * 140).slice(0, 10),
      nextServiceMileageKm: 60000,
      maintenanceIntervalKm: 12000,
      maintenanceIntervalHours: 300,
      lastServiceWorkingHours: 1650,
      source: 'DEMO',
    },
  ];

  const disposalFacilities: DisposalFacility[] = [
    {
      id: 'fac-jizzax-poligon-demo',
      name: 'Jizzax tumani chiqindi poligoni (SINTETIK DEMO)',
      district: 'Sharof Rashidov tumani yo‘nalishi',
      licenseCode: 'POL-JZX-DEMO',
      weighbridgeModel: 'Elektron tarozi 40T (DEMO)',
      authorized: true,
      dailyCapacityTons: 160,
      source: 'DEMO',
    },
  ];

  const businesses: BusinessAccount[] = [
    {
      id: 'biz-jzx-yatt',
      legalType: 'YATT',
      name: 'YATT “Jizzax Nonvoyxonasi” (DEMO)',
      stir: '309112233',
      contactName: 'Tursunov Akmal (DEMO)',
      phone: '+998 91 555 22 01',
      mahallaId: 'mah-jizzax-zilol',
      streetId: 'str-jzx-mustaqillik',
      address: 'Zilol MFY, Mustaqillik shoh ko‘chasi, 14-uy (DEMO)',
      createdAt: addHrs(-240),
      source: 'DEMO',
    },
    {
      id: 'biz-jzx-mchj',
      legalType: 'MChJ',
      name: '“Sangzor Savdo Markazi” MChJ (DEMO)',
      stir: '309445566',
      contactName: 'Sattorova Kamola (DEMO)',
      phone: '+998 91 555 22 02',
      mahallaId: 'mah-jizzax-shodlik',
      streetId: 'str-jzx-navoiy',
      address: 'Shodlik MFY, A. Navoiy ko‘chasi, 28-bino (DEMO)',
      createdAt: addHrs(-200),
      source: 'DEMO',
    },
  ];

  const contracts: BusinessContract[] = [
    {
      id: 'cnt-jzx-1',
      businessId: 'biz-jzx-yatt',
      serviceFrequency: 'HarKuni',
      estimatedPickupKg: 140,
      monthlyTariffUzs: 480000,
      status: 'Faol',
      nextMandatoryDeadline: addHrs(6),
      lastCollectedAt: addHrs(-22),
      requiresPickup: true,
      createdAt: addHrs(-240),
      activatedAt: addHrs(-230),
      source: 'DEMO',
    },
    {
      id: 'cnt-jzx-2',
      businessId: 'biz-jzx-mchj',
      serviceFrequency: 'Haftada3Marta',
      estimatedPickupKg: 260,
      monthlyTariffUzs: 920000,
      status: 'Faol',
      nextMandatoryDeadline: addHrs(10),
      lastCollectedAt: addHrs(-40),
      requiresPickup: true,
      createdAt: addHrs(-200),
      activatedAt: addHrs(-195),
      source: 'DEMO',
    },
  ];

  const requests: CollectionRequest[] = [
    {
      id: 'req-jzx-demo-1',
      householdId: households[0].id,
      mahallaId: households[0].mahallaId,
      streetId: households[0].streetId,
      estimatedKg: 85,
      quantityLabel: 'Katta hajm (~85 kg)',
      notes: 'Zilol MFY sintetik pilot so‘rovi',
      status: 'Kutilmoqda',
      mandatoryDeadline: households[0].mandatoryDeadline,
      createdAt: addHrs(-2),
      source: 'DEMO',
    },
  ];

  const specialOrders: SpecialWasteOrder[] = [
    {
      id: 'sp-jzx-demo-1',
      requesterType: 'Biznes',
      requesterId: 'biz-jzx-mchj',
      requesterName: '“Sangzor Savdo Markazi” MChJ (DEMO)',
      address: 'Shodlik MFY, A. Navoiy ko‘chasi, 28-bino (DEMO)',
      mahallaId: 'mah-jizzax-shodlik',
      wasteType: 'Qurilish',
      description: 'Do‘kon ta’miridan chiqqan 1 400 kg g‘isht va gipsokarton qoldiqlari (DEMO)',
      estimatedKg: 1400,
      quotedPriceUzs: null,
      status: 'Yangi',
      createdAt: addHrs(-3),
      source: 'DEMO',
    },
  ];

  return {
    ...base,
    territoryId: 'jizzax',
    sanitationCompanies,
    enterpriseStaff: [
      {
        id: 'stf-jzx-1',
        companyId: 'cmp-jizzax-pilot-demo',
        fullName: 'Jizzax Pilot Dispetcheri (DEMO)',
        contact: 'dispatch.jizzax@demo.local',
        role: 'Dispetcher',
        status: 'Faol',
        inviteCode: 'OLK-JZX-DEMO1',
        invitedAt: addHrs(-48),
        source: 'DEMO',
      },
    ],
    mahallas,
    streets,
    households,
    vehicles,
    maintenanceRecords: [],
    drivers,
    driverTelemetry: {},
    disposalFacilities,
    weighbridgeTickets: [],
    requests,
    complaints: [],
    disputes: [],
    auditLogs: [
      {
        id: 'aud-jzx-init',
        timestamp: nowIso,
        actorRole: 'tizim',
        action: 'TERRITORY_SWITCH',
        entityType: 'hudud',
        entityId: 'jizzax',
        summaryUz:
          'Jizzax pilot sintetik DEMO hududi faollashtirildi (2 mahalla, 4 ko‘cha, 180 xonadon). Barcha koordinata va tashkilotlar SINTETIK DEMO bo‘lib, rasmiy hamkorlik da’vo qilinmaydi.',
      },
    ],
    pilotInterviews: [],
    notifications: [
      {
        id: 'ntf-jzx-01',
        targetRole: 'dispetcher',
        title: 'Jizzax pilot hududi faol (SINTETIK DEMO)',
        message:
          'Sh. Rashidov ko‘chasidagi jami talab 3 200 kg pilot mashina sig‘imidan yuqori — Aqlli rejalashtirish uni bosqichli reyslarga ajratadi.',
        createdAt: nowIso,
        read: false,
      },
    ],
    routes: [],
    urgentQueue: [],
    businesses,
    contracts,
    specialOrders,
  };
}

export function createSeedStateForTerritory(
  sessionId: string,
  territory: TerritoryId = 'toshkent',
  referenceTimeMs = Date.now()
): AppState {
  if (territory === 'jizzax') {
    return createJizzakhSeedState(sessionId, referenceTimeMs);
  }
  return createSeedState(sessionId, referenceTimeMs);
}


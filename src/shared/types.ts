export type RoleId = 'aholi' | 'haydovchi' | 'dispetcher' | 'biznes' | 'admin';

export type AppViewId =
  | RoleId
  | 'control-tower'
  | 'simulator'
  | 'forecast'
  | 'heatmap'
  | 'environment'
  | 'regional'
  | 'maintenance'
  | 'weighbridge'
  | 'enterprise'
  | 'telegram'
  | 'gov-integration'
  | 'roi-calculator'
  | 'business-model'
  | 'pilot-evidence'
  | 'hackathon-demo';

export type TerritoryId = 'toshkent' | 'jizzax';

export type DataSourceTag =
  | 'HAQIQIY'
  | 'TAXMINIY'
  | 'PROGNOZ'
  | 'DEMO'
  | 'HAYDOVCHI_KIRITGAN'
  | 'TASDIQLANGAN';
export type CoordinateSourceTag = 'SINTETIK_DEMO' | 'HAQIQIY_GPS';

// Resolution No. 95 (06.02.2019), paragraph 16, as amended by Resolution No. 648 (16.10.2025)
export type ServicePointCategory =
  | 'shahar_xonadon'
  | 'boshqa_xonadon'
  | 'shahar_punkt'
  | 'boshqa_punkt';

export interface LegalComplianceConfig {
  resolutionReference: string;
  officialSourceUrl: string;
  maxDaysByCategory: Record<ServicePointCategory, number>;
  alertBeforeHours: number;
}

export interface SanitationCompany {
  id: string;
  name: string;
  district: string;
  licenseCode: string;
  slaTargetPercent: number;
  contactPhone: string;
  subscriptionPlan?: 'Pilot' | 'Standart' | 'Korporativ';
  monthlySaasFeeUzs?: number;
  commercialFeePerSpecialOrderPercent?: number;
  active?: boolean;
  source: DataSourceTag;
}

export type EnterpriseStaffRole =
  | 'TashkilotAdmini'
  | 'Dispetcher'
  | 'Haydovchi'
  | 'Tahlilchi'
  | 'Kuzatuvchi';

export type EnterpriseMemberStatus = 'TaklifQilingan' | 'Faol' | 'BekorQilingan';

export interface EnterpriseStaffMember {
  id: string;
  companyId: string;
  fullName: string;
  contact: string;
  role: EnterpriseStaffRole;
  status: EnterpriseMemberStatus;
  inviteCode: string;
  invitedAt: string;
  revokedAt?: string | null;
  source: DataSourceTag;
}

export interface EmissionsConfig {
  dieselKgCo2PerLiter: number;
  dieselPriceUzsPerLiter: number;
  driverCostPerHourUzs: number;
  maintenanceCostPerKmUzs: number;
  baselineKgPerResidentPerDay: number;
  factorReference: string;
}

export interface Mahalla {
  id: string;
  name: string;
  district: string;
  city: string;
  scheduleDays: string;
  sanitationCompanyId: string;
  defaultServiceCategory?: ServicePointCategory;
  localScheduleIntervalDays?: number | null;
  centerLat: number;
  centerLng: number;
  coordinateSource: CoordinateSourceTag;
  source: DataSourceTag;
}

export interface Street {
  id: string;
  mahallaId: string;
  name: string;
  distanceFromDepotKm: number;
  collectionFrequencyPerWeek: number;
  coordinates: Array<[number, number]>;
  coordinateSource: CoordinateSourceTag;
  source: DataSourceTag;
}

export interface Household {
  id: string;
  code: string;
  qrToken: string;
  mahallaId: string;
  streetId: string;
  houseNumber: number;
  ownerName: string;
  phone: string;
  residentCount: number;
  avgWasteKg: number;
  serviceCategory: ServicePointCategory;
  localScheduleIntervalDays?: number | null;
  nextScheduledDate: string;
  mandatoryDeadline: string;
  lastCollectedAt: string | null;
  lastConfirmedAt: string | null;
  lastQrScannedAt?: string | null;
  lastQrScannedByDriverId?: string | null;
  requiresPickup: boolean;
  lat: number;
  lng: number;
  coordinateSource: CoordinateSourceTag;
  source: DataSourceTag;
}

export type VehicleType = 'Maishiy' | 'Maxsus';
export type VehicleStatus = 'Faol' | 'Zaxira' | 'Buzilgan' | 'Tamirda';

export type MaintenanceRecordType =
  | 'RejaliTO'
  | 'Tamirlash'
  | 'TexnikKorik'
  | 'ShinaGidravlika';

export interface VehicleMaintenanceRecord {
  id: string;
  vehicleId: string;
  date: string;
  type: MaintenanceRecordType;
  description: string;
  costUzs: number;
  mileageAtServiceKm: number;
  workingHoursAtService: number;
  performedBy: string;
  completed: boolean;
  source: DataSourceTag;
}

export interface Vehicle {
  id: string;
  plateNumber: string;
  model: string;
  type: VehicleType;
  capacityKg: number;
  currentLoadKg: number;
  fuelConsumptionPer100Km: number;
  status: VehicleStatus;
  assignedMahallaIds: string[];
  sanitationCompanyId: string;
  driverId: string | null;
  isFull: boolean;
  totalUnloadedKg: number;
  mileageKm: number;
  workingHours: number;
  lastInspectionDate: string;
  nextInspectionDueDate: string;
  nextServiceMileageKm: number;
  maintenanceIntervalKm: number;
  maintenanceIntervalHours: number;
  lastServiceWorkingHours: number;
  source: DataSourceTag;
}

export type DriverAvailability = 'Bosh' | 'Reysdagi' | 'DamOlishda';

export interface DriverGpsTelemetry {
  driverId: string;
  vehicleId: string | null;
  routeId: string | null;
  lat: number;
  lng: number;
  accuracyMeters: number;
  speedKmh?: number | null;
  timestamp: string;
  shiftActive: boolean;
  etaMinutes?: number | null;
  etaSource?: 'YO_L_MARSHRUTI' | 'TOGRI_CHIZIQ_TAXMIN' | 'MAVJUD_EMAS';
  source: 'HAQIQIY_GPS';
}

export interface Driver {
  id: string;
  fullName: string;
  phone: string;
  licenseCategory: string;
  availability: DriverAvailability;
  assignedVehicleId: string | null;
  sanitationCompanyId?: string;
  source: DataSourceTag;
}

export type RequestStatus =
  | 'Kutilmoqda'
  | 'Rejalashtirilgan'
  | 'YigibOlingan'
  | 'Tasdiqlangan'
  | 'BekorQilingan';

export interface CollectionRequest {
  id: string;
  householdId: string;
  mahallaId: string;
  streetId: string;
  estimatedKg: number;
  quantityLabel: string;
  notes: string;
  status: RequestStatus;
  mandatoryDeadline: string;
  createdAt: string;
  preservedFromRouteId?: string | null;
  assignedRouteId?: string | null;
  actualCollectedKg?: number | null;
  collectedAt?: string | null;
  confirmedByResidentAt?: string | null;
  channel?: 'Veb' | 'Telegram' | 'Ovozli' | 'FotoAI';
  disputeId?: string | null;
  measurementSource?: DataSourceTag;
  source: DataSourceTag;
}

export type ComplaintStatus = 'Ochiq' | 'KoribChiqilmoqda' | 'HalQilindi';

export interface Complaint {
  id: string;
  householdId: string;
  category: string;
  description: string;
  status: ComplaintStatus;
  createdAt: string;
  resolutionNote?: string;
  channel?: 'Veb' | 'Telegram' | 'Ovozli';
  source: DataSourceTag;
}

export interface NotificationItem {
  id: string;
  targetRole: RoleId | 'all';
  householdId?: string;
  businessId?: string;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  relatedId?: string;
}

export type StopKind = 'xonadon' | 'biznes';
export type StopStatus = 'Kutilmoqda' | 'Olindi' | 'ChiqindiYoq' | 'Bajarilmadi';

export interface RouteStop {
  id: string;
  kind: StopKind;
  targetId: string; // householdId or contractId
  requestId?: string;
  label: string;
  address: string;
  mahallaId: string;
  streetId: string;
  streetName: string;
  estimatedKg: number;
  actualKg?: number | null;
  status: StopStatus;
  mandatoryDeadline: string;
  preservedFromRouteId?: string | null;
  completedAt?: string | null;
  qrScannedAt?: string | null;
  qrToken?: string | null;
  qrVerifiedByDriverId?: string | null;
  syncedFromOfflineQueue?: boolean;
  measurementSource?: DataSourceTag;
  notes?: string;
}

export interface UnloadEvent {
  id: string;
  timestamp: string;
  unloadedKg: number;
  facilityId?: string;
  facilityName: string;
  receiptNumber?: string;
  recordedByDriverId: string;
  measurementType: 'HAQIQIY' | 'TAXMINIY';
}

export interface DisposalFacility {
  id: string;
  name: string;
  district: string;
  licenseCode: string;
  weighbridgeModel: string;
  authorized: boolean;
  dailyCapacityTons: number;
  source: DataSourceTag;
}

export interface WeighbridgeTicket {
  id: string;
  receiptNumber: string;
  facilityId: string;
  facilityName: string;
  vehicleId: string;
  vehiclePlate: string;
  routeId?: string | null;
  routeCode?: string | null;
  driverId?: string | null;
  grossWeightKg: number;
  tareWeightKg: number;
  netWeightKg: number;
  operatorName: string;
  timestamp: string;
  notes?: string;
  source: DataSourceTag;
}

export type RouteStatus =
  | 'Taklif'
  | 'Tasdiqlangan'
  | 'Jarayonda'
  | 'Yakunlangan'
  | 'Buzilgan'
  | 'RadEtilgan';

export interface BreakdownInfo {
  reportedAt: string;
  reason: string;
  preservedStopCount: number;
  remainingStopCount: number;
  remainingWeightKg: number;
  recommendedVehicleIds: string[];
  reassignedRouteId?: string;
  proposedRecoveryRouteIds?: string[];
  affectedHouseholdsNotifiedCount?: number;
  placedInUrgentQueueCount?: number;
}

export interface RoutePlan {
  id: string;
  code: string;
  title: string;
  vehicleId: string;
  driverId: string | null;
  mahallaIds: string[];
  streetNames: string[];
  stops: RouteStop[];
  totalEstimatedKg: number;
  totalActualKg: number;
  estimatedDistanceKm: number;
  estimatedFuelL: number;
  status: RouteStatus;
  tripSequence: number;
  splitGroupId?: string | null;
  splitReason?: string | null;
  requiresUnloadBeforeNextTrip: boolean;
  unloadEvents: UnloadEvent[];
  createdAt: string;
  approvedAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  aiRationale?: string | null;
  aiRiskAlerts?: string[];
  aiProvider: 'Gemini' | 'Deterministik';
  breakdownInfo?: BreakdownInfo | null;
  recoveryForRouteId?: string | null;
  source: DataSourceTag;
}

export interface UrgentObligationItem {
  id: string;
  sourceRouteId: string;
  sourceRouteCode: string;
  kind: StopKind;
  targetId: string;
  requestId?: string;
  label: string;
  address: string;
  mahallaId: string;
  streetId: string;
  streetName: string;
  estimatedKg: number;
  mandatoryDeadline: string;
  reason: string;
  createdAt: string;
  resolvedRouteId?: string | null;
}

export type BusinessLegalType = 'YATT' | 'MChJ';
export type ContractFrequency = 'HarKuni' | 'Haftada3Marta' | 'Haftada2Marta';
export type ContractStatus = 'Ariza' | 'Faol' | 'Toxtatilgan' | 'RadEtilgan';

export interface BusinessAccount {
  id: string;
  legalType: BusinessLegalType;
  name: string;
  stir: string;
  contactName: string;
  phone: string;
  mahallaId: string;
  streetId: string;
  address: string;
  createdAt: string;
  source: DataSourceTag;
}

export interface BusinessContract {
  id: string;
  businessId: string;
  serviceFrequency: ContractFrequency;
  estimatedPickupKg: number;
  monthlyTariffUzs: number;
  status: ContractStatus;
  nextMandatoryDeadline: string;
  lastCollectedAt?: string | null;
  requiresPickup: boolean;
  createdAt: string;
  activatedAt?: string | null;
  source: DataSourceTag;
}

export type SpecialWasteType = 'Qurilish' | 'YirikGabarit';
export type SpecialOrderStatus =
  | 'Yangi'
  | 'NarxTaklifQilindi'
  | 'QabulQilindi'
  | 'Tayinlandi'
  | 'Yakunlandi'
  | 'Tasdiqlangan'
  | 'RadEtilgan';

export interface SpecialWasteOrder {
  id: string;
  requesterType: 'Aholi' | 'Biznes';
  requesterId: string;
  requesterName: string;
  address: string;
  mahallaId: string;
  wasteType: SpecialWasteType;
  description: string;
  estimatedKg: number;
  quotedPriceUzs?: number | null;
  quoteNote?: string | null;
  status: SpecialOrderStatus;
  assignedVehicleId?: string | null;
  assignedDriverId?: string | null;
  actualKg?: number | null;
  createdAt: string;
  completedAt?: string | null;
  confirmedByCustomerAt?: string | null;
  source: DataSourceTag;
}

export interface Tariff {
  id: string;
  code: string;
  title: string;
  category: 'Aholi' | 'Biznes' | 'Maxsus';
  unitLabel: string;
  priceUzs: number;
  active: boolean;
}

export interface AiPlanSummary {
  generatedAt: string;
  provider: 'Gemini' | 'Deterministik';
  headline: string;
  summary: string;
  riskAlerts: string[];
  efficiencyTip: string;
  geminiError?: string | null;
}

export interface CopilotProposalAction {
  type: 'GENERATE_DAILY_PLAN' | 'PROPOSE_BREAKDOWN_RECOVERY' | 'OPEN_SIMULATOR';
  label: string;
  description: string;
  routeIds?: string[];
  brokenRouteId?: string;
  recommendedVehicleId?: string;
  applied?: boolean;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  provider: 'Gemini' | 'Deterministik';
  toolsCalled?: string[];
  economicSummary?: string | null;
  riskAlerts?: string[];
  proposal?: CopilotProposalAction | null;
  geminiError?: string | null;
}

export type WastePhotoCategory =
  | 'Maishiy'
  | 'Qurilish'
  | 'YirikGabarit'
  | 'QaytaIshlanadigan'
  | 'NomalumTekshiruv';

export type WasteImageCategory = WastePhotoCategory;

export interface WasteClassificationResult {
  category: WastePhotoCategory;
  categoryLabelUz: string;
  confidencePercent: number;
  reasoningUz: string;
  recommendedChannel: 'MaishiySorov' | 'MaxsusBuyurtma' | 'QoldaTekshiruv';
  weightDisclaimerUz: string;
  provider: 'Gemini';
}

export interface GovSyncAuditEntry {
  id: string;
  direction: 'Eksport' | 'Import';
  scope: string;
  format: 'JSON' | 'CSV';
  recordCount: number;
  actor: string;
  timestamp: string;
  summary: string;
}

export type DisputeStatus = 'Ochiq' | 'DalilSoraldi' | 'TuzatuvchiReys' | 'HalQilindi';

export interface ServiceDispute {
  id: string;
  requestId?: string | null;
  routeId?: string | null;
  stopId?: string | null;
  householdId: string;
  reason: string;
  description: string;
  status: DisputeStatus;
  evidenceRequestNote?: string | null;
  dispatcherResolutionNote?: string | null;
  correctiveRequestId?: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string | null;
  source: DataSourceTag;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorRole: RoleId | 'tizim';
  action: string;
  entityType:
    | 'sorov'
    | 'marshrut'
    | 'texnika'
    | 'maxsus'
    | 'shartnoma'
    | 'nizo'
    | 'tarozi'
    | 'hudud'
    | 'tizim';
  entityId: string;
  summaryUz: string;
  previousStatus?: string | null;
  newStatus?: string | null;
}

export interface PilotInterviewRecord {
  id: string;
  respondentRole: string;
  district: string;
  date: string;
  keyFindingUz: string;
  verifiedBy: string;
  createdAt: string;
}

export type GeminiOperatingMode =
  | 'GEMINI_FAOL'
  | 'KVOTA_CHEKLANGAN'
  | 'DETERMINISTIK_ZAXIRA';

export interface GeminiAiStatus {
  configured: boolean;
  activeModel: string;
  supportedModels: Array<{ id: string; labelUz: string }>;
  mode: GeminiOperatingMode;
  cacheEnabled: boolean;
  cacheEntries: number;
  cacheHits: number;
  dedupedRequests: number;
  geminiSuccessCount: number;
  fallbackCount: number;
  rateLimit429Count: number;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastErrorMessageUz: string | null;
}

export interface AppState {
  sessionId: string;
  territoryId: TerritoryId;
  createdAt: string;
  updatedAt: string;
  legalComplianceConfig: LegalComplianceConfig;
  sanitationCompanies: SanitationCompany[];
  enterpriseStaff: EnterpriseStaffMember[];
  emissionsConfig: EmissionsConfig;
  mahallas: Mahalla[];
  streets: Street[];
  households: Household[];
  vehicles: Vehicle[];
  maintenanceRecords: VehicleMaintenanceRecord[];
  drivers: Driver[];
  driverTelemetry: Record<string, DriverGpsTelemetry>;
  disposalFacilities: DisposalFacility[];
  weighbridgeTickets: WeighbridgeTicket[];
  requests: CollectionRequest[];
  complaints: Complaint[];
  disputes: ServiceDispute[];
  auditLogs: AuditLogEntry[];
  pilotInterviews: PilotInterviewRecord[];
  notifications: NotificationItem[];
  routes: RoutePlan[];
  urgentQueue: UrgentObligationItem[];
  businesses: BusinessAccount[];
  contracts: BusinessContract[];
  specialOrders: SpecialWasteOrder[];
  tariffs: Tariff[];
  lastAiSummary: AiPlanSummary | null;
  copilotHistory: CopilotMessage[];
  processedIdempotencyKeys: Record<string, { processedAt: string; action: string }>;
  govSyncAudit: GovSyncAuditEntry[];
}

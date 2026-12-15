export type RoleId = 'aholi' | 'haydovchi' | 'dispetcher' | 'biznes' | 'admin';

export type AppViewId =
  | RoleId
  | 'simulator'
  | 'forecast'
  | 'heatmap'
  | 'environment'
  | 'regional';

export type DataSourceTag = 'HAQIQIY' | 'TAXMINIY' | 'DEMO';
export type CoordinateSourceTag = 'SINTETIK_DEMO' | 'HAQIQIY_GPS';

export interface SanitationCompany {
  id: string;
  name: string;
  district: string;
  licenseCode: string;
  slaTargetPercent: number;
  contactPhone: string;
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
  mahallaId: string;
  streetId: string;
  houseNumber: number;
  ownerName: string;
  phone: string;
  residentCount: number;
  avgWasteKg: number;
  nextScheduledDate: string;
  mandatoryDeadline: string;
  lastCollectedAt: string | null;
  lastConfirmedAt: string | null;
  requiresPickup: boolean;
  lat: number;
  lng: number;
  coordinateSource: CoordinateSourceTag;
  source: DataSourceTag;
}

export type VehicleType = 'Maishiy' | 'Maxsus';
export type VehicleStatus = 'Faol' | 'Zaxira' | 'Buzilgan' | 'Tamirda';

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
  source: DataSourceTag;
}

export type DriverAvailability = 'Bosh' | 'Reysdagi' | 'DamOlishda';

export interface Driver {
  id: string;
  fullName: string;
  phone: string;
  licenseCategory: string;
  availability: DriverAvailability;
  assignedVehicleId: string | null;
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
  notes?: string;
}

export interface UnloadEvent {
  id: string;
  timestamp: string;
  unloadedKg: number;
  facilityName: string;
  recordedByDriverId: string;
  measurementType: 'HAQIQIY' | 'TAXMINIY';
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

export interface AppState {
  sessionId: string;
  createdAt: string;
  updatedAt: string;
  sanitationCompanies: SanitationCompany[];
  emissionsConfig: EmissionsConfig;
  mahallas: Mahalla[];
  streets: Street[];
  households: Household[];
  vehicles: Vehicle[];
  drivers: Driver[];
  requests: CollectionRequest[];
  complaints: Complaint[];
  notifications: NotificationItem[];
  routes: RoutePlan[];
  urgentQueue: UrgentObligationItem[];
  businesses: BusinessAccount[];
  contracts: BusinessContract[];
  specialOrders: SpecialWasteOrder[];
  tariffs: Tariff[];
  lastAiSummary: AiPlanSummary | null;
  copilotHistory: CopilotMessage[];
}

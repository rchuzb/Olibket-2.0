import type { AppState, DisputeStatus, GeminiAiStatus, TerritoryId } from '../shared/types';
import type { AnalyticsSnapshot } from '../shared/analytics';

export interface StateEnvelope {
  state: AppState;
  analytics: AnalyticsSnapshot;
  pendingObligationsCount: number;
  aiStatus?: GeminiAiStatus;
  [key: string]: unknown;
}

// Keep fallback session ID strictly in JS memory (never localStorage) alongside HttpOnly cookie
let memorySessionId: string | null = null;

async function requestJson<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    body?: unknown;
    extraHeaders?: Record<string, string>;
  } = {}
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    'X-Requested-With': 'OlibKet-Client',
    ...(options.extraHeaders ?? {}),
  };
  if (memorySessionId) {
    headers['X-OlibKet-Session'] = memorySessionId;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method,
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') ?? '';
  const rawText = await res.text();
  let data: Record<string, unknown> | null = null;
  if (rawText.trim()) {
    try {
      const parsed: unknown = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object') {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const errMsg =
      data && typeof data.error === 'string' && data.error.trim()
        ? data.error
        : `Server xatosi (${res.status})`;
    throw new Error(errMsg);
  }

  if (!data || (!contentType.includes('application/json') && Object.keys(data).length === 0)) {
    throw new Error(
      'Server kutilgan JSON ma’lumotini qaytarmadi. Iltimos, sahifani yangilab qayta urinib ko‘ring.'
    );
  }

  if ('state' in data) {
    const st = data.state as AppState | undefined;
    if (st?.sessionId) {
      memorySessionId = st.sessionId;
    }
  }

  return data as T;
}

function isValidStateEnvelope(payload: unknown): payload is StateEnvelope {
  if (!payload || typeof payload !== 'object') return false;
  const candidate = payload as Partial<StateEnvelope>;
  return Boolean(
    candidate.state &&
      typeof candidate.state === 'object' &&
      Array.isArray(candidate.state.households) &&
      Array.isArray(candidate.state.vehicles)
  );
}

async function requestStateEnvelope<T extends StateEnvelope = StateEnvelope>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    body?: unknown;
    extraHeaders?: Record<string, string>;
  } = {}
): Promise<T> {
  const data = await requestJson<T>(url, options);
  if (!isValidStateEnvelope(data)) {
    throw new Error(
      'Sessiya holati to‘liq yuklanmadi (state topilmadi). Qayta urinib ko‘ring.'
    );
  }
  return data;
}

export const api = {
  getState: () => requestStateEnvelope<StateEnvelope>('/api/state'),
  resetSession: (territory?: TerritoryId) =>
    requestStateEnvelope<StateEnvelope>('/api/session/reset', {
      method: 'POST',
      body: territory ? { territory } : {},
    }),
  switchTerritory: (territory: TerritoryId) =>
    requestStateEnvelope<StateEnvelope>('/api/session/territory', {
      method: 'POST',
      body: { territory },
    }),

  // Household
  createRequest: (payload: {
    householdId: string;
    estimatedKg?: number;
    quantityLabel?: string;
    quantityCategory?: import('../shared/householdVolume').WasteQuantityCategory;
    notes?: string;
    preventDuplicate?: boolean;
  }) => requestStateEnvelope<StateEnvelope>('/api/requests', { method: 'POST', body: payload }),

  updateRequestQuantity: (
    requestId: string,
    quantityCategory: import('../shared/householdVolume').WasteQuantityCategory
  ) =>
    requestStateEnvelope<StateEnvelope>(
      `/api/requests/${encodeURIComponent(requestId)}/quantity`,
      {
        method: 'PATCH',
        body: { quantityCategory },
      }
    ),

  confirmRequest: (requestId: string) =>
    requestJson<StateEnvelope>(`/api/requests/${encodeURIComponent(requestId)}/confirm`, {
      method: 'POST',
      body: {},
    }),

  createComplaint: (payload: {
    householdId: string;
    category: string;
    description: string;
  }) => requestJson<StateEnvelope>('/api/complaints', { method: 'POST', body: payload }),

  // AI Dispatcher & Virtual AI Copilot
  runSmartPlan: (payload: {
    preferredVehicleId?: string;
    includeScheduledHouseholds?: boolean;
  }) => requestJson<StateEnvelope>('/api/dispatcher/plan', { method: 'POST', body: payload }),

  askCopilot: (prompt: string) =>
    requestJson<StateEnvelope>('/api/dispatcher/copilot', {
      method: 'POST',
      body: { prompt },
    }),

  approveRoute: (routeId: string) =>
    requestJson<StateEnvelope>(`/api/routes/${encodeURIComponent(routeId)}/approve`, {
      method: 'POST',
      body: {},
    }),

  editRoute: (
    routeId: string,
    payload: { vehicleId?: string; driverId?: string; title?: string; removeStopId?: string }
  ) =>
    requestJson<StateEnvelope>(`/api/routes/${encodeURIComponent(routeId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  rejectRoute: (routeId: string) =>
    requestJson<StateEnvelope>(`/api/routes/${encodeURIComponent(routeId)}/reject`, {
      method: 'POST',
      body: {},
    }),

  // Driver
  startRoute: (routeId: string) =>
    requestJson<StateEnvelope>(`/api/driver/routes/${encodeURIComponent(routeId)}/start`, {
      method: 'POST',
      body: {},
    }),

  collectStop: (routeId: string, stopId: string, actualKg: number) =>
    requestJson<StateEnvelope>(
      `/api/driver/routes/${encodeURIComponent(routeId)}/stops/${encodeURIComponent(stopId)}/collect`,
      { method: 'POST', body: { actualKg } }
    ),

  markNoWaste: (routeId: string, stopId: string, reason: string) =>
    requestJson<StateEnvelope>(
      `/api/driver/routes/${encodeURIComponent(routeId)}/stops/${encodeURIComponent(stopId)}/no-waste`,
      { method: 'POST', body: { reason } }
    ),

  markVehicleFull: (vehicleId: string) =>
    requestJson<StateEnvelope>(`/api/driver/vehicles/${encodeURIComponent(vehicleId)}/full`, {
      method: 'POST',
      body: {},
    }),

  unloadVehicle: (vehicleId: string, unloadedKg?: number, facilityName?: string) =>
    requestJson<StateEnvelope>(`/api/driver/vehicles/${encodeURIComponent(vehicleId)}/unload`, {
      method: 'POST',
      body: { unloadedKg, facilityName },
    }),

  reportBreakdown: (routeId: string, reason: string) =>
    requestJson<StateEnvelope>(`/api/driver/routes/${encodeURIComponent(routeId)}/breakdown`, {
      method: 'POST',
      body: { reason },
    }),

  reassignBreakdown: (routeId: string, vehicleId: string, requireApproval = false) =>
    requestJson<StateEnvelope>(`/api/driver/routes/${encodeURIComponent(routeId)}/reassign`, {
      method: 'POST',
      body: { vehicleId, requireApproval },
    }),

  completeRoute: (routeId: string) =>
    requestJson<StateEnvelope>(`/api/driver/routes/${encodeURIComponent(routeId)}/complete`, {
      method: 'POST',
      body: {},
    }),

  // Fleet
  updateVehicle: (
    vehicleId: string,
    payload: {
      capacityKg?: number;
      currentLoadKg?: number;
      fuelConsumptionPer100Km?: number;
      status?: string;
      assignedMahallaIds?: string[];
      driverId?: string | null;
    }
  ) =>
    requestJson<StateEnvelope>(`/api/fleet/vehicles/${encodeURIComponent(vehicleId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  // Business
  registerBusiness: (payload: {
    legalType: 'YATT' | 'MChJ';
    name: string;
    stir: string;
    contactName: string;
    phone: string;
    mahallaId: string;
    streetId: string;
    address: string;
  }) => requestJson<StateEnvelope>('/api/businesses', { method: 'POST', body: payload }),

  createContract: (payload: {
    businessId: string;
    serviceFrequency: 'HarKuni' | 'Haftada3Marta' | 'Haftada2Marta';
    estimatedPickupKg: number;
  }) => requestJson<StateEnvelope>('/api/contracts', { method: 'POST', body: payload }),

  updateContractStatus: (contractId: string, status: string) =>
    requestJson<StateEnvelope>(`/api/contracts/${encodeURIComponent(contractId)}/status`, {
      method: 'PATCH',
      body: { status },
    }),

  // Special waste
  createSpecialOrder: (payload: {
    requesterType: 'Aholi' | 'Biznes';
    requesterId: string;
    requesterName: string;
    address: string;
    mahallaId: string;
    wasteType: 'Qurilish' | 'YirikGabarit';
    description: string;
    estimatedKg: number;
  }) => requestJson<StateEnvelope>('/api/special-orders', { method: 'POST', body: payload }),

  quoteSpecialOrder: (orderId: string, quotedPriceUzs: number, quoteNote: string) =>
    requestJson<StateEnvelope>(`/api/special-orders/${encodeURIComponent(orderId)}/quote`, {
      method: 'POST',
      body: { quotedPriceUzs, quoteNote },
    }),

  acceptSpecialOrder: (orderId: string) =>
    requestJson<StateEnvelope>(`/api/special-orders/${encodeURIComponent(orderId)}/accept`, {
      method: 'POST',
      body: {},
    }),

  assignSpecialOrder: (orderId: string, vehicleId: string) =>
    requestJson<StateEnvelope>(`/api/special-orders/${encodeURIComponent(orderId)}/assign`, {
      method: 'POST',
      body: { vehicleId },
    }),

  completeSpecialOrder: (orderId: string, actualKg: number) =>
    requestJson<StateEnvelope>(`/api/special-orders/${encodeURIComponent(orderId)}/complete`, {
      method: 'POST',
      body: { actualKg },
    }),

  confirmSpecialOrder: (orderId: string) =>
    requestJson<StateEnvelope>(`/api/special-orders/${encodeURIComponent(orderId)}/confirm`, {
      method: 'POST',
      body: {},
    }),

  // Emissions & Forecast Config
  updateEmissionsConfig: (payload: {
    dieselKgCo2PerLiter?: number;
    dieselPriceUzsPerLiter?: number;
    driverCostPerHourUzs?: number;
    maintenanceCostPerKmUzs?: number;
    baselineKgPerResidentPerDay?: number;
  }) => requestJson<StateEnvelope>('/api/config/emissions', { method: 'PATCH', body: payload }),

  // Regional Monitoring (Authorized Regional Admin Gate)
  getRegionalOverview: (authorized: boolean) =>
    requestJson<{ overview: import('../shared/regional').RegionalMonitoringOverview }>(
      '/api/regional/overview',
      {
        method: 'GET',
        extraHeaders: authorized ? { 'X-OlibKet-Regional-Auth': 'authorized-regional-admin' } : {},
      }
    ),

  // Admin
  addMahalla: (payload: { name: string; district: string; scheduleDays: string }) =>
    requestJson<StateEnvelope>('/api/admin/mahallas', { method: 'POST', body: payload }),

  addStreet: (payload: { mahallaId: string; name: string; distanceFromDepotKm: number }) =>
    requestJson<StateEnvelope>('/api/admin/streets', { method: 'POST', body: payload }),

  addHousehold: (payload: {
    streetId: string;
    houseNumber: number;
    ownerName: string;
    phone: string;
    avgWasteKg: number;
    residentCount?: number;
  }) => requestJson<StateEnvelope>('/api/admin/households', { method: 'POST', body: payload }),

  addVehicle: (payload: {
    plateNumber: string;
    model: string;
    type: 'Maishiy' | 'Maxsus';
    capacityKg: number;
    fuelConsumptionPer100Km: number;
    assignedMahallaIds: string[];
  }) => requestJson<StateEnvelope>('/api/admin/vehicles', { method: 'POST', body: payload }),

  addDriver: (payload: {
    fullName: string;
    phone: string;
    licenseCategory: string;
    assignedVehicleId?: string;
  }) => requestJson<StateEnvelope>('/api/admin/drivers', { method: 'POST', body: payload }),

  updateTariff: (tariffId: string, priceUzs: number, active: boolean) =>
    requestJson<StateEnvelope>(`/api/admin/tariffs/${encodeURIComponent(tariffId)}`, {
      method: 'PATCH',
      body: { priceUzs, active },
    }),

  updateComplaint: (complaintId: string, status: string, resolutionNote?: string) =>
    requestJson<StateEnvelope>(`/api/admin/complaints/${encodeURIComponent(complaintId)}`, {
      method: 'PATCH',
      body: { status, resolutionNote },
    }),

  // OlibKet 3.0 — Legal Compliance Engine
  updateComplianceConfig: (payload: {
    maxDaysByCategory?: Partial<Record<import('../shared/types').ServicePointCategory, number>>;
    alertBeforeHours?: number;
  }) => requestJson<StateEnvelope>('/api/compliance/config', { method: 'PATCH', body: payload }),

  updateHouseholdCompliance: (
    householdId: string,
    payload: {
      serviceCategory?: import('../shared/types').ServicePointCategory;
      localScheduleIntervalDays?: number | null;
    }
  ) =>
    requestJson<StateEnvelope>(`/api/compliance/households/${encodeURIComponent(householdId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  // OlibKet 3.0 — Real GPS & Arrival Notifications
  sendDriverGps: (payload: {
    driverId: string;
    vehicleId?: string | null;
    routeId?: string | null;
    lat: number;
    lng: number;
    accuracyMeters: number;
    speedKmh?: number | null;
    shiftActive?: boolean;
  }) =>
    requestJson<
      StateEnvelope & {
        telemetry: import('../shared/types').DriverGpsTelemetry;
        arrivalNotificationsSent: number;
        routingProviderConfigured: boolean;
      }
    >('/api/driver/gps', { method: 'POST', body: payload }),

  stopDriverGps: (driverId: string) =>
    requestJson<StateEnvelope>('/api/driver/gps/stop', { method: 'POST', body: { driverId } }),

  // OlibKet 3.0 — AI Waste Image Classification & Uzbek Voice Assistant
  classifyWastePhoto: (payload: { imageBase64: string; mimeType: string }) =>
    requestJson<{ classification: import('../shared/types').WasteClassificationResult }>(
      '/api/ai/classify-waste',
      { method: 'POST', body: payload }
    ),

  parseVoiceRequest: (payload: {
    transcriptText?: string;
    audioBase64?: string;
    audioMimeType?: string;
  }) =>
    requestJson<{
      draft: {
        transcriptUz: string;
        intent: 'sorov' | 'maxsus' | 'shikoyat' | 'noma_lum';
        wasteType: 'Maishiy' | 'Qurilish' | 'YirikGabarit';
        estimatedKg: number;
        complaintCategory: string;
        notesUz: string;
        requiresConfirmation: true;
        provider: 'Gemini' | 'Deterministik';
        warningUz?: string;
      };
    }>('/api/ai/voice-parse', { method: 'POST', body: payload }),

  // OlibKet 3.0 — Household QR Identification
  scanHouseholdQr: (routeId: string, stopId: string, qrToken: string) =>
    requestJson<StateEnvelope>(
      `/api/driver/routes/${encodeURIComponent(routeId)}/stops/${encodeURIComponent(stopId)}/qr-scan`,
      { method: 'POST', body: { qrToken } }
    ),

  // OlibKet 3.0 — Offline Driver Mode Sync
  syncOfflineDriverActions: (
    actions: Array<{
      idempotencyKey: string;
      action: 'collect' | 'no-waste' | 'qr-scan';
      routeId: string;
      stopId: string;
      createdAt: string;
      payload?: Record<string, unknown>;
    }>
  ) =>
    requestJson<
      StateEnvelope & {
        results: Array<{
          idempotencyKey: string;
          status: 'applied' | 'duplicate' | 'conflict';
          messageUz: string;
        }>;
      }
    >('/api/driver/offline-sync', { method: 'POST', body: { actions } }),

  // OlibKet 3.0 — Fleet Maintenance
  addMaintenanceRecord: (payload: {
    vehicleId: string;
    type: import('../shared/types').MaintenanceRecordType;
    description: string;
    costUzs: number;
    mileageAtServiceKm?: number;
    workingHoursAtService?: number;
    performedBy?: string;
    setUnderMaintenance?: boolean;
    completed?: boolean;
  }) => requestJson<StateEnvelope>('/api/maintenance/records', { method: 'POST', body: payload }),

  updateVehicleMaintenance: (
    vehicleId: string,
    payload: {
      mileageKm?: number;
      workingHours?: number;
      nextInspectionDueDate?: string;
      nextServiceMileageKm?: number;
      maintenanceIntervalKm?: number;
      maintenanceIntervalHours?: number;
      status?: import('../shared/types').VehicleStatus;
    }
  ) =>
    requestJson<StateEnvelope>(`/api/maintenance/vehicles/${encodeURIComponent(vehicleId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  // OlibKet 3.0 — Landfill & Weighbridge
  addDisposalFacility: (payload: {
    name: string;
    district: string;
    licenseCode: string;
    weighbridgeModel: string;
    dailyCapacityTons: number;
  }) => requestJson<StateEnvelope>('/api/weighbridge/facilities', { method: 'POST', body: payload }),

  createWeighbridgeTicket: (payload: {
    facilityId: string;
    vehicleId: string;
    routeId?: string | null;
    grossWeightKg: number;
    tareWeightKg: number;
    operatorName?: string;
    notes?: string;
  }) =>
    requestJson<StateEnvelope & { ticket: import('../shared/types').WeighbridgeTicket }>(
      '/api/weighbridge/tickets',
      { method: 'POST', body: payload }
    ),

  // OlibKet 3.0 — Telegram Mini App
  getTelegramStatus: () =>
    requestJson<{
      configured: boolean;
      botTokenPresent: boolean;
      statusMessageUz: string;
    }>('/api/telegram/status'),

  validateTelegramAuth: (initData: string) =>
    requestJson<{
      configured: boolean;
      valid: boolean;
      errorUz?: string;
      user?: { id: number; first_name?: string; last_name?: string; username?: string };
      authDateIso?: string;
    }>('/api/telegram/auth', { method: 'POST', body: { initData } }),

  // OlibKet 3.0 — Government Integration Readiness
  getGovIntegrationStatus: () =>
    requestJson<{
      tozaMakonConfigured: boolean;
      endpointConfigured: boolean;
      tokenConfigured: boolean;
      connectionState: 'SOZLANMAGAN' | 'ULANISHGA_TAYYOR';
      disclosureUz: string;
      documentedAdapters: Array<{
        id: string;
        name: string;
        protocol: string;
        direction: 'Eksport' | 'Import' | 'IkkiTomonlama';
        authMechanism: string;
        payloadSchema: string;
        status: string;
      }>;
    }>('/api/integrations/gov/status'),

  exportGovDataUrl: (scope: 'compliance' | 'routes' | 'weighbridge', format: 'json' | 'csv') =>
    `/api/integrations/export?scope=${encodeURIComponent(scope)}&format=${encodeURIComponent(format)}`,

  importGovJson: (data: Record<string, unknown>) =>
    requestJson<StateEnvelope & { importedCount: number }>('/api/integrations/import', {
      method: 'POST',
      body: { data },
    }),

  // OlibKet 3.0 — Enterprise Management
  createEnterpriseOrg: (payload: {
    name: string;
    district: string;
    licenseCode: string;
    contactPhone: string;
    slaTargetPercent: number;
    subscriptionPlan: 'Pilot' | 'Standart' | 'Korporativ';
    monthlySaasFeeUzs: number;
    commercialFeePerSpecialOrderPercent: number;
  }) =>
    requestJson<StateEnvelope>('/api/enterprise/organizations', { method: 'POST', body: payload }),

  updateEnterpriseOrg: (
    orgId: string,
    payload: {
      subscriptionPlan?: 'Pilot' | 'Standart' | 'Korporativ';
      monthlySaasFeeUzs?: number;
      commercialFeePerSpecialOrderPercent?: number;
      active?: boolean;
    }
  ) =>
    requestJson<StateEnvelope>(`/api/enterprise/organizations/${encodeURIComponent(orgId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  inviteEnterpriseStaff: (payload: {
    companyId: string;
    fullName: string;
    contact: string;
    role: import('../shared/types').EnterpriseStaffRole;
  }) =>
    requestJson<StateEnvelope>('/api/enterprise/staff/invite', { method: 'POST', body: payload }),

  updateEnterpriseStaff: (
    staffId: string,
    payload: {
      role?: import('../shared/types').EnterpriseStaffRole;
      status?: 'TaklifQilingan' | 'Faol' | 'BekorQilingan';
    }
  ) =>
    requestJson<StateEnvelope>(`/api/enterprise/staff/${encodeURIComponent(staffId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  // Gemini AI Status & Configuration
  getAiStatus: () => requestJson<{ aiStatus: GeminiAiStatus }>('/api/ai/status'),
  updateAiConfig: (payload: {
    activeModel?: string;
    cacheEnabled?: boolean;
    clearCache?: boolean;
  }) => requestStateEnvelope<StateEnvelope & { aiStatus: GeminiAiStatus }>('/api/ai/config', {
    method: 'PATCH',
    body: payload,
  }),

  // Resident Service Disputes
  createDispute: (payload: {
    householdId: string;
    requestId?: string | null;
    routeId?: string | null;
    stopId?: string | null;
    reason: string;
  }) => requestStateEnvelope<StateEnvelope>('/api/disputes', { method: 'POST', body: payload }),

  updateDispute: (
    disputeId: string,
    payload: {
      status?: DisputeStatus;
      dispatcherNote?: string;
      assignCorrectiveService?: boolean;
    }
  ) =>
    requestStateEnvelope<StateEnvelope>(`/api/disputes/${encodeURIComponent(disputeId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  backupDownloadUrl: () => '/api/admin/backup',
};

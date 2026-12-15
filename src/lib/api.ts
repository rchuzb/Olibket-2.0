import type { AppState } from '../shared/types';
import type { AnalyticsSnapshot } from '../shared/analytics';

export interface StateEnvelope {
  state: AppState;
  analytics: AnalyticsSnapshot;
  pendingObligationsCount: number;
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

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errMsg =
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : `Server xatosi (${res.status})`;
    throw new Error(errMsg);
  }

  if (data && typeof data === 'object' && 'state' in data) {
    const st = data.state as AppState | undefined;
    if (st?.sessionId) {
      memorySessionId = st.sessionId;
    }
  }

  return data as T;
}

export const api = {
  getState: () => requestJson<StateEnvelope>('/api/state'),
  resetSession: () => requestJson<StateEnvelope>('/api/session/reset', { method: 'POST', body: {} }),

  // Household
  createRequest: (payload: {
    householdId: string;
    estimatedKg: number;
    quantityLabel: string;
    notes: string;
  }) => requestJson<StateEnvelope>('/api/requests', { method: 'POST', body: payload }),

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
};

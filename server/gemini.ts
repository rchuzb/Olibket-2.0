import {
  GoogleGenAI,
  Type,
  ThinkingLevel,
  FunctionCallingConfigMode,
  type FunctionDeclaration,
} from '@google/genai';
import type {
  AppState,
  CopilotMessage,
  CopilotProposalAction,
  GeminiAiStatus,
  GeminiOperatingMode,
  RoutePlan,
  WasteClassificationResult,
  WastePhotoCategory,
} from '../src/shared/types.ts';
import {
  buildBreakdownRecoveryProposals,
  buildPendingObligations,
  generateCapacityAwareRoutes,
  type PlannerOutput,
} from '../src/shared/planner.ts';
import { runRouteComparisonSimulation } from '../src/shared/simulator.ts';
import { computeWasteForecasts } from '../src/shared/forecast.ts';
import { computeEnvironmentalImpact } from '../src/shared/environment.ts';

export const SUPPORTED_GEMINI_MODELS = [
  { id: 'gemini-4-hydrogen', labelUz: 'Gemini 4 Hydrogen (Standart tezkor)' },
  { id: 'gemini-3.5-flash-lite', labelUz: 'Gemini 3.5 Flash Lite (Yuqori kvota · zaxira)' },
] as const;

type SupportedModelId = (typeof SUPPORTED_GEMINI_MODELS)[number]['id'];

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 60;

const geminiRuntime = {
  activeModel: 'gemini-4-hydrogen' as SupportedModelId,
  cacheEnabled: true,
  cache: new Map<string, CacheEntry<unknown>>(),
  inFlight: new Map<string, Promise<unknown>>(),
  cacheHits: 0,
  dedupedRequests: 0,
  geminiSuccessCount: 0,
  fallbackCount: 0,
  rateLimit429Count: 0,
  lastSuccessAt: null as string | null,
  lastErrorAt: null as string | null,
  lastErrorMessageUz: null as string | null,
  lastErrorWas429: false,
};

export function getGeminiOperationalStatus(): GeminiAiStatus {
  const configured = Boolean(getClient());
  let mode: GeminiOperatingMode = 'DETERMINISTIK_ZAXIRA';
  if (configured) {
    const recentErrorMs = geminiRuntime.lastErrorAt ? Date.parse(geminiRuntime.lastErrorAt) : 0;
    const recentSuccessMs = geminiRuntime.lastSuccessAt ? Date.parse(geminiRuntime.lastSuccessAt) : 0;
    if (
      geminiRuntime.lastErrorWas429 &&
      recentErrorMs > recentSuccessMs &&
      Date.now() - recentErrorMs < 90_000
    ) {
      mode = 'KVOTA_CHEKLANGAN';
    } else if (recentErrorMs > recentSuccessMs && Date.now() - recentErrorMs < 60_000) {
      mode = 'DETERMINISTIK_ZAXIRA';
    } else {
      mode = 'GEMINI_FAOL';
    }
  }
  return {
    configured,
    activeModel: geminiRuntime.activeModel,
    supportedModels: SUPPORTED_GEMINI_MODELS.map((m) => ({ ...m })),
    mode,
    cacheEnabled: geminiRuntime.cacheEnabled,
    cacheEntries: geminiRuntime.cache.size,
    cacheHits: geminiRuntime.cacheHits,
    dedupedRequests: geminiRuntime.dedupedRequests,
    geminiSuccessCount: geminiRuntime.geminiSuccessCount,
    fallbackCount: geminiRuntime.fallbackCount,
    rateLimit429Count: geminiRuntime.rateLimit429Count,
    lastSuccessAt: geminiRuntime.lastSuccessAt,
    lastErrorAt: geminiRuntime.lastErrorAt,
    lastErrorMessageUz: geminiRuntime.lastErrorMessageUz,
  };
}

export function updateGeminiConfig(params: {
  activeModel?: string;
  cacheEnabled?: boolean;
  clearCache?: boolean;
}): GeminiAiStatus {
  if (
    params.activeModel &&
    SUPPORTED_GEMINI_MODELS.some((m) => m.id === params.activeModel)
  ) {
    geminiRuntime.activeModel = params.activeModel as SupportedModelId;
  }
  if (typeof params.cacheEnabled === 'boolean') {
    geminiRuntime.cacheEnabled = params.cacheEnabled;
  }
  if (params.clearCache) {
    geminiRuntime.cache.clear();
  }
  return getGeminiOperationalStatus();
}

function recordGeminiSuccess(): void {
  geminiRuntime.geminiSuccessCount += 1;
  geminiRuntime.lastSuccessAt = new Date().toISOString();
  geminiRuntime.lastErrorWas429 = false;
}

function recordGeminiFailure(err: unknown, formattedUz: string): void {
  const rawMsg = err instanceof Error ? err.message : String(err);
  const is429 = rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED');
  if (is429) {
    geminiRuntime.rateLimit429Count += 1;
  }
  geminiRuntime.fallbackCount += 1;
  geminiRuntime.lastErrorAt = new Date().toISOString();
  geminiRuntime.lastErrorMessageUz = formattedUz;
  geminiRuntime.lastErrorWas429 = is429;
}

function getCache<T>(key: string): T | null {
  if (!geminiRuntime.cacheEnabled) return null;
  const entry = geminiRuntime.cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    geminiRuntime.cache.delete(key);
    return null;
  }
  geminiRuntime.cacheHits += 1;
  return entry.value as T;
}

function setCache<T>(key: string, value: T): void {
  if (!geminiRuntime.cacheEnabled) return;
  if (geminiRuntime.cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = geminiRuntime.cache.keys().next().value;
    if (oldestKey) geminiRuntime.cache.delete(oldestKey);
  }
  geminiRuntime.cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

async function withDeduplication<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = geminiRuntime.inFlight.get(key) as Promise<T> | undefined;
  if (existing) {
    geminiRuntime.dedupedRequests += 1;
    return existing;
  }
  const promise = fn().finally(() => {
    geminiRuntime.inFlight.delete(key);
  });
  geminiRuntime.inFlight.set(key, promise);
  return promise;
}

/**
 * Bounded exponential backoff with automatic 429 fallback to secondary supported model.
 */
export async function executeWithBoundedBackoff<T>(
  runner: (modelId: SupportedModelId, attempt: number) => Promise<T>,
  options: { maxAttempts?: number; baseDelayMs?: number } = {}
): Promise<T> {
  const maxAttempts = Math.max(1, Math.min(3, options.maxAttempts ?? 3));
  const baseDelayMs = options.baseDelayMs ?? 450;
  let currentModel: SupportedModelId = geminiRuntime.activeModel;
  let lastErr: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await runner(currentModel, attempt);
      recordGeminiSuccess();
      return res;
    } catch (err) {
      lastErr = err;
      const raw = err instanceof Error ? err.message : String(err);
      const is429 = raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED');
      const isTransient =
        is429 ||
        raw.includes('503') ||
        raw.includes('UNAVAILABLE') ||
        raw.includes('TIMEOUT') ||
        raw.includes('ECONNRESET');

      if (!isTransient || attempt >= maxAttempts) {
        break;
      }

      // On 429 rate-limit, automatically step down to high-quota supported model on next retry
      if (is429 && currentModel === 'gemini-4-hydrogen') {
        currentModel = 'gemini-3.5-flash-lite';
      }

      const jitter = Math.floor(Math.random() * 180);
      const delayMs = Math.min(2500, baseDelayMs * Math.pow(2, attempt - 1) + jitter);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }

  throw lastErr;
}

export interface GeminiPlanInsights {
  ok: true;
  headline: string;
  summary: string;
  efficiencyTip: string;
  riskAlerts: string[];
  routeNotes: Array<{ routeCode: string; rationale: string }>;
}

export interface GeminiPlanError {
  ok: false;
  errorMessage: string;
}

export type GeminiPlanResult = GeminiPlanInsights | GeminiPlanError;

function getClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getAudioClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): string {
  const rawMsg = err instanceof Error ? err.message : String(err);
  if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return 'Gemini API daqiqalik so‘rov chegarasiga (429) yetdi. Deterministik funksiyalar orqali aniq hisob-kitoblar bajarildi — bir necha soniyadan so‘ng qayta sinashingiz mumkin.';
  }
  if (rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE') || rawMsg.includes('TIMEOUT')) {
    return 'Gemini AI xizmati hozir vaqtincha yuqori yuklamada (503). Deterministik funksiyalar orqali aniq hisob-kitoblar bajarildi — bir necha soniyadan so‘ng qayta sinashingiz mumkin.';
  }
  if (rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('403') || rawMsg.includes('401')) {
    return 'Gemini API kaliti tasdiqlanmadi. Settings > Secrets bo‘limida GEMINI_API_KEY qiymatini tekshiring.';
  }
  return 'Gemini AI bilan bog‘lanishda xatolik yuz berdi. Deterministik hisob-kitoblar natijasi ko‘rsatildi.';
}

export async function analyzeDispatchPlanWithGemini(
  state: AppState,
  plan: PlannerOutput
): Promise<GeminiPlanResult> {
  const ai = getClient();
  if (!ai) {
    return {
      ok: false,
      errorMessage:
        'GEMINI_API_KEY sozlanmagan. Deterministik sig‘im rejalashtiruvchisi ishlatildi; AI tahlili uchun Settings > Secrets bo‘limida API kalitini tekshiring.',
    };
  }

  const fleetSnapshot = state.vehicles.map((v) => {
    const drv = state.drivers.find((d) => d.id === v.driverId);
    return {
      plateNumber: v.plateNumber,
      model: v.model,
      type: v.type,
      capacityKg: v.capacityKg,
      currentLoadKg: v.currentLoadKg,
      fuelConsumptionPer100Km: v.fuelConsumptionPer100Km,
      status: v.status,
      driver: drv ? `${drv.fullName} (${drv.availability})` : 'Tayinlanmagan',
      mahallas: v.assignedMahallaIds.map((id) => state.mahallas.find((m) => m.id === id)?.name ?? id),
    };
  });

  const routeSummary = plan.proposedRoutes.map((r: RoutePlan) => {
    const veh = state.vehicles.find((v) => v.id === r.vehicleId);
    return {
      routeCode: r.code,
      title: r.title,
      vehiclePlate: veh?.plateNumber ?? r.vehicleId,
      vehicleCapacityKg: veh?.capacityKg ?? 3200,
      totalEstimatedKg: r.totalEstimatedKg,
      stopCount: r.stops.length,
      streets: r.streetNames,
      estimatedDistanceKm: r.estimatedDistanceKm,
      estimatedFuelL: r.estimatedFuelL,
      tripSequence: r.tripSequence,
      requiresUnloadBeforeNextTrip: r.requiresUnloadBeforeNextTrip,
      hasPreservedDeadlines: r.stops.some((s) => Boolean(s.preservedFromRouteId)),
      explicitRequestCount: r.stops.filter((s) => Boolean(s.requestId)).length,
      businessStopCount: r.stops.filter((s) => s.kind === 'biznes').length,
    };
  });

  const promptPayload = {
    pendingRequestsCount: state.requests.filter((r) => r.status === 'Kutilmoqda').length,
    activeBusinessContracts: state.contracts.filter((c) => c.status === 'Faol').length,
    splitStreets: plan.splitStreets,
    deterministicWarnings: plan.warnings,
    fleet: fleetSnapshot,
    proposedRoutes: routeSummary,
  };

  const cacheKey = `plan:${geminiRuntime.activeModel}:${state.territoryId}:${state.requests.length}:${plan.proposedRoutes.map((r) => `${r.code}:${r.totalEstimatedKg}`).join('|')}`;
  const cached = getCache<GeminiPlanInsights>(cacheKey);
  if (cached) {
    return cached;
  }

  return withDeduplication<GeminiPlanResult>(cacheKey, async () => {
    try {
      const parsed = await executeWithBoundedBackoff(async (modelId) => {
        const response = await Promise.race([
          ai.models.generateContent({
            model: modelId,
            contents: `Quyidagi OlibKet chiqindi logistikasi real holati va deterministik reja ma’lumotlarini tahlil qiling va o‘zbek lotin alifbosida aniq, amaliy dispetcher xulosasini JSON shaklida bering:\n${JSON.stringify(promptPayload)}`,
            config: {
              systemInstruction:
                'Siz O‘zbekistonning OlibKet chiqindi yig‘ish va logistika platformasi uchun AI dispetcher yordamchisisiz. Barcha javoblar faqat o‘zbek lotin alifbosida, aniq raqamlar (kg, L, mashina raqami, ko‘cha nomi) bilan, qisqa va professional tilda bo‘lishi shart. Hech qachon sig‘imdan oshishni tavsiya qilmang. Agar ko‘cha bir nechta reysga bo‘lingan bo‘lsa, yuk tushirish ketma-ketligini alohida ta’kidlang.',
              thinkingConfig:
                modelId === 'gemini-4-hydrogen'
                  ? { thinkingLevel: ThinkingLevel.LOW }
                  : undefined,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  headline: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  efficiencyTip: { type: Type.STRING },
                  riskAlerts: { type: Type.ARRAY, items: { type: Type.STRING } },
                  routeNotes: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        routeCode: { type: Type.STRING },
                        rationale: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('TIMEOUT_503')), 9000)
          ),
        ]);

        const rawText = (response.text ?? '').trim();
        if (!rawText) {
          throw new Error('EMPTY_RESPONSE');
        }
        return JSON.parse(rawText) as Partial<GeminiPlanInsights>;
      });

      const insight: GeminiPlanInsights = {
        ok: true,
        headline: parsed.headline || 'AI dispetcher marshrut rejasi tayyor',
        summary:
          parsed.summary ||
          'Sig‘im cheklovlari va majburiy muddatlar asosida maqbul marshrutlar shakllantirildi.',
        efficiencyTip:
          parsed.efficiencyTip ||
          'Ko‘cha bo‘yicha ketma-ket yig‘im va o‘z vaqtida poligonga tushirish yoqilg‘i sarfini kamaytiradi.',
        riskAlerts: Array.isArray(parsed.riskAlerts) ? parsed.riskAlerts.slice(0, 4) : [],
        routeNotes: Array.isArray(parsed.routeNotes) ? parsed.routeNotes : [],
      };
      setCache(cacheKey, insight);
      return insight;
    } catch (err) {
      const formatted = formatGeminiError(err);
      recordGeminiFailure(err, formatted);
      return { ok: false, errorMessage: formatted };
    }
  });
}

// ============================================================================
// VIRTUAL AI DISPATCHER COPILOT — Structured Function Calling + Deterministic Math
// ============================================================================

const COPILOT_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'analyzeDemandAndOverdue',
    description:
      'Analyze current household collection requests, overdue mandatory obligations, urgent breakdown queue, active business contract obligations, and 24-72h street accumulation forecast.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeScheduled: {
          type: Type.BOOLEAN,
          description: 'Whether to include scheduled household obligations alongside explicit requests.',
        },
      },
    },
  },
  {
    name: 'inspectFleetAndCapacity',
    description:
      'Inspect all municipal and special vehicles, remaining payload capacity (capacityKg - currentLoadKg), operational status, fuel consumption, and driver availability.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'simulateDailyRoutePlan',
    description:
      'Run the deterministic capacity-aware route planner to preview complete daily trips, oversized street splits, unloading requirements, distances, and fuel without modifying live routes until dispatcher approves.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeScheduled: {
          type: Type.BOOLEAN,
          description: 'Include scheduled households due today.',
        },
      },
    },
  },
  {
    name: 'analyzeBreakdownRecovery',
    description:
      'Inspect any broken routes, preserved completed collections, remaining unserved stops, and compute compatible replacement vehicle recommendations and multi-trip splits.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'analyzeSpecialWasteOrders',
    description:
      'Analyze construction and bulky special waste orders (Yangi, NarxTaklifQilindi, QabulQilindi, Tayinlandi) and compatible Maxsus vehicle readiness.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'evaluateEconomicEfficiency',
    description:
      'Run deterministic comparison between conventional dispatching and OlibKet optimized dispatching at equivalent coverage, returning exact trip savings, fuel, cost (UZS), and CO2 efficiency.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

function executeCopilotTool(
  toolName: string,
  args: Record<string, unknown>,
  state: AppState
): Record<string, unknown> {
  const nowMs = Date.now();
  switch (toolName) {
    case 'analyzeDemandAndOverdue': {
      const includeScheduled = args.includeScheduled !== false;
      const obligations = buildPendingObligations(state, {
        includeScheduledHouseholds: includeScheduled,
        nowMs,
      });
      const overdue = obligations.filter((o) => Date.parse(o.mandatoryDeadline) < nowMs);
      const businessObl = obligations.filter((o) => o.kind === 'biznes');
      const byStreet: Record<string, { stops: number; kg: number; overdue: number }> = {};
      for (const o of obligations) {
        if (!byStreet[o.streetName]) byStreet[o.streetName] = { stops: 0, kg: 0, overdue: 0 };
        byStreet[o.streetName].stops += 1;
        byStreet[o.streetName].kg += o.estimatedKg;
        if (Date.parse(o.mandatoryDeadline) < nowMs) byStreet[o.streetName].overdue += 1;
      }
      const forecast = computeWasteForecasts(state, {}, nowMs);
      return {
        totalPendingObligations: obligations.length,
        totalPendingWeightKg: obligations.reduce((s, o) => s + o.estimatedKg, 0),
        explicitResidentRequests: state.requests.filter((r) => r.status === 'Kutilmoqda').length,
        overdueObligationsCount: overdue.length,
        activeBusinessContractObligations: businessObl.length,
        activeBusinessWeightKg: businessObl.reduce((s, o) => s + o.estimatedKg, 0),
        unresolvedUrgentQueueCount: state.urgentQueue.filter((u) => !u.resolvedRouteId).length,
        streetDemandBreakdown: byStreet,
        streetsRequiringService24h: forecast.streets
          .filter((s) => s.needsServiceIn24h)
          .map((s) => ({ streetName: s.streetName, projected24hKg: s.projected24hKg })),
      };
    }
    case 'inspectFleetAndCapacity': {
      return {
        vehicles: state.vehicles.map((v) => {
          const drv = state.drivers.find((d) => d.id === v.driverId);
          return {
            plateNumber: v.plateNumber,
            model: v.model,
            type: v.type,
            status: v.status,
            capacityKg: v.capacityKg,
            currentLoadKg: v.currentLoadKg,
            remainingPayloadKg: Math.max(0, v.capacityKg - v.currentLoadKg),
            isFull: v.isFull,
            fuelConsumptionPer100Km: v.fuelConsumptionPer100Km,
            driverName: drv?.fullName ?? 'Tayinlanmagan',
            driverAvailability: drv?.availability ?? 'Nomalum',
            assignedMahallas: v.assignedMahallaIds.map(
              (id) => state.mahallas.find((m) => m.id === id)?.name ?? id
            ),
          };
        }),
      };
    }
    case 'simulateDailyRoutePlan': {
      const includeScheduled = args.includeScheduled !== false;
      const previewState: AppState = {
        ...state,
        routes: state.routes.filter((r) => r.status !== 'Taklif'),
      };
      const plan = generateCapacityAwareRoutes(previewState, {
        includeScheduledHouseholds: includeScheduled,
        nowMs,
      });
      return {
        proposedTripsCount: plan.proposedRoutes.length,
        splitStreets: plan.splitStreets,
        warnings: plan.warnings,
        trips: plan.proposedRoutes.map((r) => {
          const v = state.vehicles.find((vv) => vv.id === r.vehicleId);
          return {
            code: r.code,
            title: r.title,
            vehiclePlate: v?.plateNumber ?? r.vehicleId,
            vehicleCapacityKg: v?.capacityKg ?? 3200,
            stopCount: r.stops.length,
            totalEstimatedKg: r.totalEstimatedKg,
            estimatedDistanceKm: r.estimatedDistanceKm,
            estimatedFuelL: r.estimatedFuelL,
            requiresUnloadBeforeNextTrip: r.requiresUnloadBeforeNextTrip,
            streets: r.streetNames,
            businessStops: r.stops.filter((s) => s.kind === 'biznes').length,
          };
        }),
      };
    }
    case 'analyzeBreakdownRecovery': {
      const brokenRoutes = state.routes.filter((r) => r.status === 'Buzilgan');
      if (brokenRoutes.length === 0) {
        return {
          hasBrokenRoutes: false,
          unresolvedUrgentQueueCount: state.urgentQueue.filter((u) => !u.resolvedRouteId).length,
          message: 'Hozirda buzilgan faol reyslar mavjud emas.',
        };
      }
      return {
        hasBrokenRoutes: true,
        brokenRoutes: brokenRoutes.map((br) => {
          const recovery = buildBreakdownRecoveryProposals(state, br, undefined, nowMs);
          return {
            routeCode: br.code,
            reason: br.breakdownInfo?.reason ?? 'Texnik nosozlik',
            preservedCompletedStops: br.breakdownInfo?.preservedStopCount ?? 0,
            remainingStops: br.breakdownInfo?.remainingStopCount ?? 0,
            remainingWeightKg: br.breakdownInfo?.remainingWeightKg ?? 0,
            recommendedVehicles: recovery.recommendations.map((rec) => ({
              plateNumber: rec.vehicle.plateNumber,
              availableCapacityKg: rec.availableCapacityKg,
              coversAllRemaining: rec.coversAllRemaining,
            })),
            proposedRecoveryTripsCount: recovery.proposedRecoveryRoutes.length,
            wasSplitIntoMultipleTrips: recovery.wasSplitIntoMultipleTrips,
            placedInUrgentQueueCount: recovery.urgentQueueItems.length,
            summaryMessage: recovery.summaryMessage,
          };
        }),
      };
    }
    case 'analyzeSpecialWasteOrders': {
      const specialVehicles = state.vehicles.filter((v) => v.type === 'Maxsus');
      return {
        totalSpecialOrders: state.specialOrders.length,
        orders: state.specialOrders.map((o) => ({
          id: o.id,
          requesterName: o.requesterName,
          requesterType: o.requesterType,
          wasteType: o.wasteType,
          estimatedKg: o.estimatedKg,
          status: o.status,
          quotedPriceUzs: o.quotedPriceUzs ?? null,
        })),
        specialVehicles: specialVehicles.map((v) => ({
          plateNumber: v.plateNumber,
          model: v.model,
          capacityKg: v.capacityKg,
          status: v.status,
        })),
      };
    }
    case 'evaluateEconomicEfficiency': {
      const sim = runRouteComparisonSimulation(state);
      const env = computeEnvironmentalImpact(state);
      return {
        equivalentCoverageVerified: sim.equivalentCoverageVerified,
        householdsServed: sim.optimized.householdsServed,
        wasteCollectedKg: sim.optimized.wasteCollectedKg,
        conventionalTrips: sim.conventional.tripsCount,
        optimizedTrips: sim.optimized.tripsCount,
        tripsSaved: sim.deltas.tripsSaved,
        distanceSavedKm: sim.deltas.distanceSavedKm,
        fuelSavedL: sim.deltas.fuelSavedL,
        fuelCostSavedUzs: sim.deltas.fuelCostSavedUzs,
        operationalSavingsUzs: sim.deltas.operationalSavingsUzs,
        co2AvoidedKg: sim.deltas.co2AvoidedKg,
        conventionalUtilizationPct: sim.conventional.vehicleUtilizationPercent,
        optimizedUtilizationPct: sim.optimized.vehicleUtilizationPercent,
        co2FactorReference: env.emissionsConfig.factorReference,
      };
    }
    default:
      return { error: `Noma’lum funksiya: ${toolName}` };
  }
}

function deriveCopilotProposal(
  userQuery: string,
  state: AppState
): CopilotProposalAction | null {
  const q = userQuery.toLowerCase();
  const brokenUnresolved = state.routes.find(
    (r) =>
      r.status === 'Buzilgan' &&
      r.breakdownInfo &&
      !r.breakdownInfo.reassignedRouteId &&
      (!r.breakdownInfo.proposedRecoveryRouteIds ||
        r.breakdownInfo.proposedRecoveryRouteIds.length === 0)
  );

  if (brokenUnresolved && (q.includes('buzil') || q.includes('zaxira') || q.includes('nosoz') || q.includes('tikla'))) {
    const rec = buildBreakdownRecoveryProposals(state, brokenUnresolved);
    if (rec.recommendations.length > 0) {
      return {
        type: 'PROPOSE_BREAKDOWN_RECOVERY',
        label: `${brokenUnresolved.code} uchun zaxira tiklash taklifini yaratish`,
        description: rec.summaryMessage,
        brokenRouteId: brokenUnresolved.id,
        recommendedVehicleId: rec.recommendations[0].vehicle.id,
        applied: false,
      };
    }
  }

  const pendingCount = buildPendingObligations(state, { includeScheduledHouseholds: true }).length;
  if (
    pendingCount > 0 &&
    (q.includes('reja') ||
      q.includes('marshrut') ||
      q.includes('kunlik') ||
      q.includes('bo‘l') ||
      q.includes('muddat') ||
      q.includes('biznes'))
  ) {
    return {
      type: 'GENERATE_DAILY_PLAN',
      label: 'Taklif qilingan kunlik marshrutlarni yaratish (Dispetcher tasdig‘i bilan)',
      description: `Joriy ${pendingCount} ta majburiyat bo‘yicha 3 200 kg sig‘imga mos marshrut takliflarini shakllantiradi va tasdiqlash ro‘yxatiga qo‘shadi.`,
      applied: false,
    };
  }

  return null;
}

function buildDeterministicCopilotFallback(
  state: AppState,
  userQuery: string,
  geminiError: string | null
): CopilotMessage {
  const demand = executeCopilotTool('analyzeDemandAndOverdue', { includeScheduled: true }, state);
  const plan = executeCopilotTool('simulateDailyRoutePlan', { includeScheduled: true }, state);
  const econ = executeCopilotTool('evaluateEconomicEfficiency', {}, state);
  const broken = executeCopilotTool('analyzeBreakdownRecovery', {}, state);
  const special = executeCopilotTool('analyzeSpecialWasteOrders', {}, state);

  const lines: string[] = [];
  lines.push(
    `Talab tahlili: hozirda ${demand.totalPendingObligations} ta majburiyat (${Number(demand.totalPendingWeightKg).toLocaleString('uz-UZ')} kg), shundan ${demand.overdueObligationsCount} ta muddati o‘tgan va ${demand.activeBusinessContractObligations} ta faol biznes shartnomasi mavjud.`
  );
  const tripsCount = Number(plan.proposedTripsCount ?? 0);
  if (tripsCount > 0) {
    const splitList = (plan.splitStreets as Array<{ streetName: string; totalKg: number; tripCount: number }>) ?? [];
    const splitNote =
      splitList.length > 0
        ? ` Sig‘imdan oshgan ko‘chalar (${splitList.map((s) => `${s.streetName}: ${s.tripCount} reys`).join(', ')}) yuk tushirish bosqichlari bilan ajratildi.`
        : '';
    lines.push(`Kunlik deterministik reja: ${tripsCount} ta sig‘imga mos reys taklif qilinadi.${splitNote}`);
  }
  if (broken.hasBrokenRoutes) {
    lines.push(`Texnik nosozlik nazorati: buzilgan reys bo‘yicha zaxira mashina tiklash rejasi tayyorlandi.`);
  }
  lines.push(
    `Maxsus chiqindi buyurtmalari: ${special.totalSpecialOrders} ta buyurtma qayd etilgan. Iqtisodiy samaradorlik: teng qamrovda ${econ.tripsSaved} ta reys, ${econ.fuelSavedL} L dizel (${Number(econ.operationalSavingsUzs).toLocaleString('uz-UZ')} so‘m) va ${econ.co2AvoidedKg} kg CO2 tejalishi prognoz qilinmoqda.`
  );

  const riskAlerts: string[] = [];
  if (Number(demand.overdueObligationsCount) > 0) {
    riskAlerts.push(`${demand.overdueObligationsCount} ta muddati o‘tgan majburiyat birinchi navbatga qo‘yildi.`);
  }
  if (Number(demand.unresolvedUrgentQueueCount) > 0) {
    riskAlerts.push(`Shoshilinch navbatda ${demand.unresolvedUrgentQueueCount} ta bajarilmagan nuqta mavjud.`);
  }

  return {
    id: `cpl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    role: 'assistant',
    text: lines.join(' '),
    createdAt: new Date().toISOString(),
    provider: 'Deterministik',
    toolsCalled: [
      'analyzeDemandAndOverdue',
      'simulateDailyRoutePlan',
      'analyzeBreakdownRecovery',
      'analyzeSpecialWasteOrders',
      'evaluateEconomicEfficiency',
    ],
    economicSummary: `Teng qamrovda ${econ.tripsSaved} ta reys, ${econ.fuelSavedL} L yoqilg‘i, ${Number(econ.operationalSavingsUzs).toLocaleString('uz-UZ')} so‘m va ${econ.co2AvoidedKg} kg CO2 tejalishi (PROGNOZ).`,
    riskAlerts,
    proposal: deriveCopilotProposal(userQuery, state),
    geminiError,
  };
}

export async function runVirtualDispatcherCopilot(
  state: AppState,
  userMessage: string
): Promise<CopilotMessage> {
  const ai = getClient();
  if (!ai) {
    return buildDeterministicCopilotFallback(
      state,
      userMessage,
      'GEMINI_API_KEY sozlanmagan — deterministik tahlil funksiyalari orqali javob shakllantirildi.'
    );
  }

  const systemInstruction =
    'Siz OlibKet chiqindi logistikasi platformasining Virtual AI Dispetcher kopilotisiz. Har doim mavjud deterministik funksiyalarni (tools) chaqirib real ma’lumotlarni oling. Barcha matematik hisob-kitoblarni faqat funksiyalar qaytargan aniq raqamlarga tayaning, hech qachon raqam to‘qimang va ortiqcha yuklashni tavsiya qilmang. Barcha operatsion qarorlar dispetcher tasdig‘ini talab qiladi. Javobni faqat o‘zbek lotin alifbosida, aniq, tushunarli va tuzilgan shaklda (3-5 gap) bering.';

  const tools = [{ functionDeclarations: COPILOT_TOOL_DECLARATIONS }];
  const toolsCalled: string[] = [];

  const normalizedPrompt = userMessage.trim().toLowerCase();
  const stateFingerprint = `${state.territoryId}:${state.requests.length}:${state.routes.length}:${state.urgentQueue.length}:${state.updatedAt.slice(0, 16)}`;
  const cacheKey = `copilot:${geminiRuntime.activeModel}:${stateFingerprint}:${normalizedPrompt}`;
  const cached = getCache<CopilotMessage>(cacheKey);
  if (cached) {
    return {
      ...cached,
      id: `cpl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: new Date().toISOString(),
    };
  }

  return withDeduplication<CopilotMessage>(cacheKey, async () => {
    try {
      const { finalText, called } = await executeWithBoundedBackoff(async (modelId) => {
        const localCalled: string[] = [];
        const thinkingCfg =
          modelId === 'gemini-4-hydrogen'
            ? { thinkingLevel: ThinkingLevel.LOW }
            : undefined;

        const turn1 = await Promise.race([
          ai.models.generateContent({
            model: modelId,
            contents: [{ role: 'user', parts: [{ text: userMessage }] }],
            config: {
              systemInstruction,
              thinkingConfig: thinkingCfg,
              tools,
              toolConfig: {
                functionCallingConfig: {
                  mode: FunctionCallingConfigMode.ANY,
                },
              },
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('TIMEOUT_503')), 9000)
          ),
        ]);

        const functionCalls = turn1.functionCalls;
        let outText = (turn1.text ?? '').trim();

        if (functionCalls && functionCalls.length > 0) {
          const previousContent = turn1.candidates?.[0]?.content;
          const responseParts = functionCalls.map((fc) => {
            const name = fc.name ?? 'analyzeDemandAndOverdue';
            localCalled.push(name);
            const result = executeCopilotTool(
              name,
              (fc.args as Record<string, unknown>) ?? {},
              state
            );
            return {
              functionResponse: {
                id: fc.id,
                name,
                response: { result },
              },
            };
          });

          const contentsTurn2 = [
            { role: 'user' as const, parts: [{ text: userMessage }] },
            ...(previousContent ? [previousContent] : []),
            { role: 'user' as const, parts: responseParts },
          ];

          const turn2 = await Promise.race([
            ai.models.generateContent({
              model: modelId,
              contents: contentsTurn2,
              config: {
                systemInstruction,
                thinkingConfig: thinkingCfg,
                tools,
                toolConfig: {
                  functionCallingConfig: {
                    mode: FunctionCallingConfigMode.NONE,
                  },
                },
              },
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('TIMEOUT_503')), 9000)
            ),
          ]);

          outText = (turn2.text ?? '').trim();
        }

        return { finalText: outText, called: localCalled };
      });

      if (!finalText) {
        return buildDeterministicCopilotFallback(state, userMessage, null);
      }

      const econ = executeCopilotTool('evaluateEconomicEfficiency', {}, state);
      const demand = executeCopilotTool('analyzeDemandAndOverdue', { includeScheduled: true }, state);
      const riskAlerts: string[] = [];
      if (Number(demand.overdueObligationsCount) > 0) {
        riskAlerts.push(`${demand.overdueObligationsCount} ta muddati o‘tgan majburiyat ustuvor tartibda.`);
      }
      if (Number(demand.unresolvedUrgentQueueCount) > 0) {
        riskAlerts.push(`Shoshilinch navbatda ${demand.unresolvedUrgentQueueCount} ta nuqta zaxira kutmoqda.`);
      }

      const msg: CopilotMessage = {
        id: `cpl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        role: 'assistant',
        text: finalText,
        createdAt: new Date().toISOString(),
        provider: 'Gemini',
        toolsCalled: Array.from(new Set(called)),
        economicSummary: `Teng qamrovda ${econ.tripsSaved} ta reys, ${econ.fuelSavedL} L dizel, ${Number(econ.operationalSavingsUzs).toLocaleString('uz-UZ')} so‘m va ${econ.co2AvoidedKg} kg CO2 tejalishi (PROGNOZ).`,
        riskAlerts,
        proposal: deriveCopilotProposal(userMessage, state),
        geminiError: null,
      };
      setCache(cacheKey, msg);
      return msg;
    } catch (err) {
      const formatted = formatGeminiError(err);
      recordGeminiFailure(err, formatted);
      return buildDeterministicCopilotFallback(state, userMessage, formatted);
    }
  });
}

// ============================================================================
// MULTIMODAL WASTE PHOTO CLASSIFICATION (Interactions API)
// ============================================================================

const WASTE_PHOTO_LABELS: Record<WastePhotoCategory, string> = {
  Maishiy: 'Maishiy chiqindi',
  Qurilish: 'Qurilish chiqindisi',
  YirikGabarit: 'Yirik gabaritli chiqindi (mebel/texnika)',
  QaytaIshlanadigan: 'Qayta ishlanadigan materiallar (plastik/qog‘oz/shisha)',
  NomalumTekshiruv: 'Noma’lum yoki cheklangan chiqindi (qo‘lda tekshiruv talab etiladi)',
};

const WEIGHT_DISCLAIMER_UZ =
  'Muhim: Fotosurat orqali chiqindining aniq vazni (kg) aniqlab bo‘lmaydi. Vaznni taxminan kiriting; aniq vazn yig‘im yoki poligon tarozisida o‘lchanadi.';

export async function classifyWasteImageWithGemini(
  base64Data: string,
  mimeType: string
): Promise<{ ok: true; result: WasteClassificationResult } | { ok: false; errorMessage: string }> {
  const ai = getClient();
  if (!ai) {
    return {
      ok: false,
      errorMessage:
        'GEMINI_API_KEY sozlanmagan. Fotosurat tahlili uchun server API kalitini tekshiring yoki chiqindi turini qo‘lda tanlang.',
    };
  }

  try {
    const interaction = await Promise.race([
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        store: false,
        system_instruction:
          'Siz OlibKet chiqindi tasniflash yordamchisisiz. Taqdim etilgan fotosuratni diqqat bilan tahlil qilib, chiqindini faqat quyidagi 5 ta toifadan biriga ajrating: Maishiy, Qurilish, YirikGabarit, QaytaIshlanadigan, NomalumTekshiruv (xavfli, kimyoviy, tibbiy yoki noaniq chiqindi bo‘lsa). HECH QACHON fotosuratdan aniq vazn (kg) da’vo qilmang. Javobni o‘zbek lotin alifbosida va qat’iy JSON shaklida bering.',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: 'text',
            text: 'Ushbu chiqindi fotosuratini tasniflang, ishonchlilik foizini (0-100) va qisqa o‘zbekcha izohni JSON shaklida qaytaring.',
          },
        ],
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              category: {
                type: 'string',
                enum: [
                  'Maishiy',
                  'Qurilish',
                  'YirikGabarit',
                  'QaytaIshlanadigan',
                  'NomalumTekshiruv',
                ],
              },
              confidencePercent: { type: 'integer' },
              reasoningUz: { type: 'string' },
            },
            required: ['category', 'confidencePercent', 'reasoningUz'],
          },
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('TIMEOUT_503')), 15000)
      ),
    ]);

    const raw = (interaction.output_text ?? '').trim();
    if (!raw) {
      return { ok: false, errorMessage: 'Gemini modeli tasnif javobini bo‘sh qaytardi.' };
    }
    const parsed = JSON.parse(raw) as {
      category?: string;
      confidencePercent?: number;
      reasoningUz?: string;
    };

    const validCats: WastePhotoCategory[] = [
      'Maishiy',
      'Qurilish',
      'YirikGabarit',
      'QaytaIshlanadigan',
      'NomalumTekshiruv',
    ];
    const category: WastePhotoCategory = validCats.includes(parsed.category as WastePhotoCategory)
      ? (parsed.category as WastePhotoCategory)
      : 'NomalumTekshiruv';

    const confidencePercent = Math.max(
      1,
      Math.min(99, Math.round(Number(parsed.confidencePercent ?? 65)))
    );

    const recommendedChannel =
      category === 'Qurilish' || category === 'YirikGabarit'
        ? 'MaxsusBuyurtma'
        : category === 'NomalumTekshiruv'
          ? 'QoldaTekshiruv'
          : 'MaishiySorov';

    return {
      ok: true,
      result: {
        category,
        categoryLabelUz: WASTE_PHOTO_LABELS[category],
        confidencePercent,
        reasoningUz:
          parsed.reasoningUz?.trim() ||
          'Tasvir asosida dastlabki toifa taklif qilindi. Yuborishdan oldin qo‘lda tekshiring.',
        recommendedChannel,
        weightDisclaimerUz: WEIGHT_DISCLAIMER_UZ,
        provider: 'Gemini',
      },
    };
  } catch (err) {
    return { ok: false, errorMessage: formatGeminiError(err) };
  }
}

// ============================================================================
// UZBEK VOICE ASSISTANT — Audio Transcription (v1beta) + Structured Parsing
// ============================================================================

export interface VoiceParsedDraft {
  transcriptUz: string;
  intent: 'sorov' | 'maxsus' | 'shikoyat';
  wasteType: 'Maishiy' | 'Qurilish' | 'YirikGabarit';
  estimatedKg: number;
  complaintCategory: string;
  notesUz: string;
  requiresConfirmation: true;
  provider: 'Gemini' | 'Deterministik';
  warningUz?: string | null;
}

function deterministicParseUzbekText(transcriptUz: string): VoiceParsedDraft {
  const lower = transcriptUz.toLowerCase();
  const isComplaint =
    lower.includes('shikoyat') ||
    lower.includes('kechik') ||
    lower.includes('kelmadi') ||
    lower.includes('olib ketmadi') ||
    lower.includes('muammo') ||
    lower.includes('noroz');
  const isConstruction =
    lower.includes('qurilish') ||
    lower.includes('g‘isht') ||
    lower.includes('gisht') ||
    lower.includes('beton') ||
    lower.includes('tamir') ||
    lower.includes('ta’mir');
  const isBulky =
    lower.includes('mebel') ||
    lower.includes('divan') ||
    lower.includes('shkaf') ||
    lower.includes('yirik') ||
    lower.includes('muzlatkich') ||
    lower.includes('eski texnika');

  const kgMatch = lower.match(/(\d{1,5})\s*(kg|kilo)/);
  const bagMatch = lower.match(/(\d{1,3})\s*(qop|paket)/);
  let estimatedKg = 65;
  if (kgMatch) {
    estimatedKg = Math.max(10, Math.min(12000, Number(kgMatch[1])));
  } else if (bagMatch) {
    estimatedKg = Math.max(15, Math.min(1500, Number(bagMatch[1]) * 20));
  } else if (isConstruction || isBulky) {
    estimatedKg = 900;
  }

  return {
    transcriptUz,
    intent: isComplaint ? 'shikoyat' : isConstruction || isBulky ? 'maxsus' : 'sorov',
    wasteType: isConstruction ? 'Qurilish' : isBulky ? 'YirikGabarit' : 'Maishiy',
    estimatedKg,
    complaintCategory: lower.includes('kechik') || lower.includes('kelmadi')
      ? 'Grafikdan kechikish'
      : 'Xizmat sifati',
    notesUz: transcriptUz.trim().slice(0, 350),
    requiresConfirmation: true,
    provider: 'Deterministik',
    warningUz: null,
  };
}

export async function parseUzbekVoiceRequestWithGemini(params: {
  transcriptText?: string;
  audioBase64?: string;
  audioMimeType?: string;
}): Promise<{ ok: true; draft: VoiceParsedDraft } | { ok: false; errorMessage: string }> {
  let transcriptUz = (params.transcriptText ?? '').trim();

  // Step 1: If audio clip was uploaded/recorded, transcribe via gemini-3.5-transcribe on v1beta
  if (params.audioBase64 && params.audioMimeType) {
    const audioAi = getAudioClient();
    if (!audioAi) {
      return {
        ok: false,
        errorMessage:
          'Audio yozuvni matnga o‘girish uchun serverda GEMINI_API_KEY talab qilinadi. Matnli kiritish variantidan foydalanishingiz mumkin.',
      };
    }
    try {
      const tr = await Promise.race([
        audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          store: false,
          input: [
            {
              type: 'audio',
              data: params.audioBase64,
              mime_type: params.audioMimeType,
            },
            {
              type: 'text',
              text: 'Transcribe this Uzbek audio accurately in Uzbek Latin script.',
            },
          ],
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('TIMEOUT_503')), 15000)
        ),
      ]);
      const out = (tr.output_text ?? '').trim();
      if (!out) {
        return {
          ok: false,
          errorMessage: 'Ovozli yozuvdan matn aniqlanmadi. Qayta urinib ko‘ring yoki matn bilan kiriting.',
        };
      }
      transcriptUz = out;
    } catch (err) {
      return { ok: false, errorMessage: formatGeminiError(err) };
    }
  }

  if (transcriptUz.length < 3) {
    return { ok: false, errorMessage: 'Ovozli matn yoki audio yozuv kamida 3 ta belgidan iborat bo‘lishi kerak.' };
  }

  // Step 2: Structure Uzbek request via Gemini Interactions API
  const ai = getClient();
  if (!ai) {
    const fallback = deterministicParseUzbekText(transcriptUz);
    fallback.warningUz = 'GEMINI_API_KEY sozlanmagan — matn asosida qoidaviy tahlil bajarildi. Yuborishdan oldin tasdiqlang.';
    return { ok: true, draft: fallback };
  }

  try {
    const interaction = await Promise.race([
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        store: false,
        system_instruction:
          'Siz OlibKet aholi ovozli yordamchisisiz. Foydalanuvchining o‘zbek tilidagi nutq matnini tekshiruv uchun tuzilgan JSON so‘rovga aylantiring. intent: "sorov" (oddiy maishiy chiqindi), "maxsus" (qurilish/mebel/yirik gabarit), yoki "shikoyat" (kechikish, kelmaslik, muammo). Barcha matnlar o‘zbek lotin alifbosida bo‘lsin.',
        input: `Quyidagi murojaatni tuzilgan JSON ko‘rinishiga o‘tkazing: "${transcriptUz}"`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              intent: { type: 'string', enum: ['sorov', 'maxsus', 'shikoyat'] },
              wasteType: { type: 'string', enum: ['Maishiy', 'Qurilish', 'YirikGabarit'] },
              estimatedKg: { type: 'integer' },
              complaintCategory: { type: 'string' },
              notesUz: { type: 'string' },
            },
            required: ['intent', 'wasteType', 'estimatedKg', 'complaintCategory', 'notesUz'],
          },
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('TIMEOUT_503')), 12000)
      ),
    ]);

    const raw = (interaction.output_text ?? '').trim();
    const parsed = JSON.parse(raw) as Partial<VoiceParsedDraft>;
    const intent =
      parsed.intent === 'maxsus' || parsed.intent === 'shikoyat' ? parsed.intent : 'sorov';
    const wasteType =
      parsed.wasteType === 'Qurilish' || parsed.wasteType === 'YirikGabarit'
        ? parsed.wasteType
        : 'Maishiy';
    const estimatedKg = Math.max(
      10,
      Math.min(12000, Math.round(Number(parsed.estimatedKg || (intent === 'maxsus' ? 900 : 65))))
    );

    return {
      ok: true,
      draft: {
        transcriptUz,
        intent,
        wasteType,
        estimatedKg,
        complaintCategory: parsed.complaintCategory?.trim() || 'Grafikdan kechikish',
        notesUz: parsed.notesUz?.trim() || transcriptUz,
        requiresConfirmation: true,
        provider: 'Gemini',
        warningUz: null,
      },
    };
  } catch (err) {
    const fallback = deterministicParseUzbekText(transcriptUz);
    fallback.warningUz = formatGeminiError(err);
    return { ok: true, draft: fallback };
  }
}

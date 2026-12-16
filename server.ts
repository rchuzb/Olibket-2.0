import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  generateSessionId,
  isValidSessionId,
  loadOrCreateSession,
  resetSession,
  saveSession,
} from './server/store.ts';
import {
  analyzeDispatchPlanWithGemini,
  classifyWasteImageWithGemini,
  getGeminiOperationalStatus,
  parseUzbekVoiceRequestWithGemini,
  runVirtualDispatcherCopilot,
  updateGeminiConfig,
} from './server/gemini.ts';
import {
  getTelegramIntegrationStatus,
  validateTelegramInitData,
} from './server/telegram.ts';
import { buildGovExportData, getGovIntegrationStatus } from './server/govAdapter.ts';
import {
  buildBreakdownRecoveryProposals,
  buildPendingObligations,
  canLoadStopOnVehicle,
  generateCapacityAwareRoutes,
  recommendAlternativeVehicles,
} from './src/shared/planner.ts';
import { computeAnalytics } from './src/shared/analytics.ts';
import { computeRegionalOverview } from './src/shared/regional.ts';
import {
  computeNextDeadlineAfterActualCollection,
  regenerateRecurringObligations,
} from './src/shared/compliance.ts';
import { generateHouseholdQrToken, haversineMeters } from './src/shared/enterprise.ts';
import {
  resolveHouseholdQuantityCategory,
  type WasteQuantityCategory,
} from './src/shared/householdVolume.ts';
import type {
  AppState,
  AuditLogEntry,
  BusinessLegalType,
  ContractFrequency,
  ContractStatus,
  DisputeStatus,
  EnterpriseStaffRole,
  MaintenanceRecordType,
  RoleId,
  RoutePlan,
  ServiceDispute,
  ServicePointCategory,
  SpecialWasteType,
  TerritoryId,
  VehicleStatus,
} from './src/shared/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const COOKIE_NAME = 'olibket_session';

function parseCookies(header?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

function getOrIssueSessionId(req: Request, res: Response): string {
  const cookies = parseCookies(req.headers.cookie);
  const headerSid = req.headers['x-olibket-session'];

  let sessionId = '';
  if (isValidSessionId(cookies[COOKIE_NAME])) {
    sessionId = cookies[COOKIE_NAME];
  } else if (isValidSessionId(headerSid)) {
    sessionId = headerSid;
  } else {
    sessionId = generateSessionId();
  }

  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const cookieAttrs = isHttps
    ? `${COOKIE_NAME}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=2592000`
    : `${COOKIE_NAME}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`;

  res.setHeader('Set-Cookie', cookieAttrs);
  return sessionId;
}

function buildPayload(state: AppState) {
  return {
    state,
    analytics: computeAnalytics(state),
    pendingObligationsCount: buildPendingObligations(state).length,
    aiStatus: getGeminiOperationalStatus(),
  };
}

function appendAuditLog(
  state: AppState,
  entry: Omit<AuditLogEntry, 'id' | 'timestamp'>
) {
  if (!Array.isArray(state.auditLogs)) {
    state.auditLogs = [];
  }
  state.auditLogs.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (state.auditLogs.length > 250) {
    state.auditLogs = state.auditLogs.slice(0, 250);
  }
}

function pushNotification(
  state: AppState,
  notif: Omit<AppState['notifications'][number], 'id' | 'createdAt' | 'read'>
) {
  state.notifications.unshift({
    id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    read: false,
    ...notif,
  });
  if (state.notifications.length > 400) {
    state.notifications = state.notifications.slice(0, 400);
  }
}

function requireCsrfHeader(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }
  if (req.headers['x-requested-with'] !== 'OlibKet-Client') {
    return res.status(403).json({ error: 'Xavfsizlik tekshiruvi: X-Requested-With sarlavhasi talab qilinadi.' });
  }
  return next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '6mb' }));

  app.use('/api', requireCsrfHeader);

  // 1. State & Session endpoints
  app.get('/api/state', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    res.json(buildPayload(state));
  });

  app.post('/api/session/reset', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const current = loadOrCreateSession(sid);
    const requestedTerritory: TerritoryId =
      req.body?.territory === 'jizzax'
        ? 'jizzax'
        : req.body?.territory === 'toshkent'
          ? 'toshkent'
          : current.territoryId ?? 'toshkent';
    const state = resetSession(sid, requestedTerritory);
    appendAuditLog(state, {
      actorRole: 'admin',
      action: 'SESSION_RESET',
      entityType: 'tizim',
      entityId: sid,
      summaryUz: `Demo sessiya qayta tiklandi (hudud: ${requestedTerritory === 'jizzax' ? 'Jizzax pilot' : 'Toshkent pilot'}).`,
    });
    res.json(buildPayload(saveSession(state)));
  });

  app.post('/api/session/territory', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const territory: TerritoryId = req.body?.territory === 'jizzax' ? 'jizzax' : 'toshkent';
    const state = resetSession(sid, territory);
    appendAuditLog(state, {
      actorRole: 'admin',
      action: 'TERRITORY_SWITCH',
      entityType: 'hudud',
      entityId: territory,
      summaryUz: `Sintetik DEMO hudud almashtirildi: ${territory === 'jizzax' ? 'Jizzax shahri pilot ssenariysi' : 'Toshkent (Chilonzor/Yunusobod) pilot ssenariysi'}.`,
    });
    res.json(buildPayload(saveSession(state)));
  });

  // 2. Household (Aholi) endpoints
  app.post('/api/requests', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const {
      householdId,
      estimatedKg,
      quantityLabel,
      quantityCategory,
      notes,
      preventDuplicate,
    } = req.body ?? {};

    const household = state.households.find((h) => h.id === householdId);
    if (!household) {
      return res.status(400).json({ error: 'Tanlangan xonadon topilmadi.' });
    }

    const validCategories: WasteQuantityCategory[] = ['Kam', 'Ortacha', 'Kop'];
    const resolvedCategory =
      typeof quantityCategory === 'string' &&
      validCategories.includes(quantityCategory as WasteQuantityCategory)
        ? resolveHouseholdQuantityCategory(quantityCategory as WasteQuantityCategory)
        : null;

    const kg = resolvedCategory ? resolvedCategory.estimatedKg : Number(estimatedKg);
    if (!Number.isFinite(kg) || kg < 5 || kg > 2000) {
      return res.status(400).json({ error: 'Taxminiy chiqindi vazni 5 kg dan 2 000 kg gacha bo‘lishi kerak.' });
    }
    const resolvedLabel = resolvedCategory
      ? resolvedCategory.quantityLabel
      : typeof quantityLabel === 'string' && quantityLabel.trim()
        ? quantityLabel.trim().slice(0, 80)
        : `${Math.round(kg)} kg`;

    // Prevent duplicate active requests when resident already has an active scheduled/collected request,
    // or when preventDuplicate is explicitly requested by the simplified one-click citizen flow.
    const existingActive = state.requests.find(
      (r) =>
        r.householdId === household.id &&
        (r.status === 'Kutilmoqda' ||
          r.status === 'Rejalashtirilgan' ||
          r.status === 'YigibOlingan')
    );

    if (
      existingActive &&
      (preventDuplicate === true ||
        existingActive.status === 'Rejalashtirilgan' ||
        existingActive.status === 'YigibOlingan')
    ) {
      return res.status(409).json({
        error:
          existingActive.status === 'YigibOlingan'
            ? 'Oldingi yig‘im tasdiqlashingizni kutmoqda. Avval «Ha, olib ketildi» yoki «Yo‘q, olib ketilmadi» tugmasini bosing.'
            : 'Sizda allaqachon faol so‘rov mavjud. Qayta yuborish shart emas.',
      });
    }

    const now = new Date();
    const candidateDeadlineMs = now.getTime() + 6 * 3600 * 1000;
    const existingHhDeadlineMs = Date.parse(household.mandatoryDeadline);
    // NEVER extend an existing mandatory deadline when submitting a new household request
    const effectiveDeadlineIso =
      Number.isFinite(existingHhDeadlineMs) && existingHhDeadlineMs < candidateDeadlineMs
        ? household.mandatoryDeadline
        : new Date(candidateDeadlineMs).toISOString();

    const street = state.streets.find((s) => s.id === household.streetId);
    const cleanNotes = typeof notes === 'string' ? notes.trim().slice(0, 300) : '';

    // Merge duplicate pending requests for legacy/voice flows without extending deadline
    const existingPending = state.requests.find(
      (r) => r.householdId === household.id && r.status === 'Kutilmoqda'
    );

    if (existingPending) {
      const mergedKg = Math.min(2000, existingPending.estimatedKg + Math.round(kg));
      const existingReqDeadlineMs = Date.parse(existingPending.mandatoryDeadline);
      const mergedDeadlineIso =
        Number.isFinite(existingReqDeadlineMs) &&
        existingReqDeadlineMs < Date.parse(effectiveDeadlineIso)
          ? existingPending.mandatoryDeadline
          : effectiveDeadlineIso;

      existingPending.estimatedKg = mergedKg;
      existingPending.quantityLabel = `${mergedKg} kg (birlashtirilgan so‘rov)`;
      existingPending.mandatoryDeadline = mergedDeadlineIso;
      if (cleanNotes) {
        existingPending.notes = existingPending.notes
          ? `${existingPending.notes} | Qo‘shimcha: ${cleanNotes}`.slice(0, 300)
          : cleanNotes;
      }

      household.requiresPickup = true;
      household.mandatoryDeadline = mergedDeadlineIso;

      pushNotification(state, {
        targetRole: 'dispetcher',
        title: 'Aholi so‘rovi birlashtirildi',
        message: `${street?.name ?? ''}, ${household.houseNumber}-uy (${household.ownerName}) mavjud kutilayotgan so‘roviga +${Math.round(kg)} kg qo‘shdi (jami: ${mergedKg} kg). Asl muddat saqlandi.`,
        relatedId: existingPending.id,
      });
      appendAuditLog(state, {
        actorRole: 'aholi',
        action: 'REQUEST_MERGED',
        entityType: 'sorov',
        entityId: existingPending.id,
        previousStatus: 'Kutilmoqda',
        newStatus: 'Kutilmoqda',
        summaryUz: `${household.code} (${household.ownerName}) takroriy so‘rovi birlashtirildi (jami ${mergedKg} kg, asl muddat uzaytirilmadi).`,
      });

      const saved = saveSession(state);
      return res.status(200).json({ request: existingPending, merged: true, ...buildPayload(saved) });
    }

    const newReq = {
      id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      householdId: household.id,
      mahallaId: household.mahallaId,
      streetId: household.streetId,
      estimatedKg: Math.round(kg),
      quantityLabel: resolvedLabel,
      notes: cleanNotes,
      status: 'Kutilmoqda' as const,
      mandatoryDeadline: effectiveDeadlineIso,
      createdAt: now.toISOString(),
      source: 'HAQIQIY' as const,
      measurementSource: 'TAXMINIY' as const,
    };

    state.requests.unshift(newReq);
    household.requiresPickup = true;
    household.mandatoryDeadline = effectiveDeadlineIso;

    pushNotification(state, {
      targetRole: 'dispetcher',
      title: 'Yangi aholi so‘rovi',
      message: `${street?.name ?? ''}, ${household.houseNumber}-uy (${household.ownerName}) — ${newReq.quantityLabel} (${newReq.estimatedKg} kg) chiqindi olib ketish so‘rovi yubordi.`,
      relatedId: newReq.id,
    });
    pushNotification(state, {
      targetRole: 'aholi',
      householdId: household.id,
      title: 'So‘rovingiz qabul qilindi',
      message: 'So‘rovingiz dispetcherga yetkazildi. Mashina biriktirilgach xabar beramiz.',
      relatedId: newReq.id,
    });
    appendAuditLog(state, {
      actorRole: 'aholi',
      action: 'REQUEST_CREATED',
      entityType: 'sorov',
      entityId: newReq.id,
      newStatus: 'Kutilmoqda',
      summaryUz: `${household.code} (${household.ownerName}) — ${newReq.quantityLabel} (${newReq.estimatedKg} kg) so‘rov yaratdi.`,
    });

    const saved = saveSession(state);
    res.status(201).json({ request: newReq, merged: false, ...buildPayload(saved) });
  });

  app.patch('/api/requests/:id/quantity', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const target = state.requests.find((r) => r.id === req.params.id);
    if (!target) {
      return res.status(404).json({ error: 'So‘rov topilmadi.' });
    }
    if (target.status !== 'Kutilmoqda') {
      return res.status(400).json({
        error: 'Faqat kutilayotgan so‘rov hajmini o‘zgartirish mumkin.',
      });
    }

    const { quantityCategory } = req.body ?? {};
    const validCategories: WasteQuantityCategory[] = ['Kam', 'Ortacha', 'Kop'];
    if (
      typeof quantityCategory !== 'string' ||
      !validCategories.includes(quantityCategory as WasteQuantityCategory)
    ) {
      return res.status(400).json({ error: 'Chiqindi hajmini (Kam, O‘rtacha yoki Ko‘p) tanlang.' });
    }

    const resolved = resolveHouseholdQuantityCategory(quantityCategory as WasteQuantityCategory);
    const prevLabel = target.quantityLabel;
    target.estimatedKg = resolved.estimatedKg;
    target.quantityLabel = resolved.quantityLabel;

    const hh = state.households.find((h) => h.id === target.householdId);
    const street = state.streets.find((s) => s.id === target.streetId);

    pushNotification(state, {
      targetRole: 'dispetcher',
      title: 'Chiqindi hajmi aniqlashtirildi',
      message: `${street?.name ?? ''}, ${hh?.houseNumber ?? ''}-uy (${hh?.ownerName ?? ''}): ${resolved.quantityLabel} (${resolved.estimatedKg} kg).`,
      relatedId: target.id,
    });
    appendAuditLog(state, {
      actorRole: 'aholi',
      action: 'REQUEST_QUANTITY_UPDATED',
      entityType: 'sorov',
      entityId: target.id,
      previousStatus: prevLabel,
      newStatus: resolved.quantityLabel,
      summaryUz: `${hh?.code ?? target.householdId} chiqindi hajmini "${resolved.quantityLabel}" (${resolved.estimatedKg} kg) ga o‘zgartirdi.`,
    });

    const saved = saveSession(state);
    res.json({ request: target, ...buildPayload(saved) });
  });

  app.post('/api/requests/:id/confirm', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const target = state.requests.find((r) => r.id === req.params.id);
    if (!target) {
      return res.status(404).json({ error: 'So‘rov topilmadi.' });
    }
    if (target.status !== 'YigibOlingan' && target.status !== 'Tasdiqlangan') {
      return res.status(400).json({ error: 'Faqat haydovchi tomonidan olib ketilgan so‘rovni tasdiqlash mumkin.' });
    }

    const prevStatus = target.status;
    const nowIso = new Date().toISOString();
    target.status = 'Tasdiqlangan';
    target.confirmedByResidentAt = nowIso;
    target.measurementSource = 'TASDIQLANGAN';

    // Sync measurementSource on corresponding route stop
    if (target.assignedRouteId) {
      const rt = state.routes.find((r) => r.id === target.assignedRouteId);
      const st = rt?.stops.find((s) => s.requestId === target.id || s.targetId === target.householdId);
      if (st) {
        st.measurementSource = 'TASDIQLANGAN';
      }
    }

    const hh = state.households.find((h) => h.id === target.householdId);
    if (hh) {
      hh.lastConfirmedAt = nowIso;
      hh.requiresPickup = false;
    }

    pushNotification(state, {
      targetRole: 'admin',
      title: 'Aholi yig‘imni tasdiqladi',
      message: `${hh?.ownerName ?? target.householdId} chiqindi olib ketilganini (${target.actualCollectedKg ?? target.estimatedKg} kg) tasdiqladi. Hisobotlar yangilandi.`,
      relatedId: target.id,
    });
    appendAuditLog(state, {
      actorRole: 'aholi',
      action: 'RESIDENT_CONFIRMED',
      entityType: 'sorov',
      entityId: target.id,
      previousStatus: prevStatus,
      newStatus: 'Tasdiqlangan',
      summaryUz: `${hh?.code ?? target.householdId} yig‘imni (${target.actualCollectedKg ?? target.estimatedKg} kg) TASDIQLANGAN maqomida qabul qildi.`,
    });

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  app.post('/api/complaints', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { householdId, category, description } = req.body ?? {};
    const hh = state.households.find((h) => h.id === householdId);
    if (!hh) return res.status(400).json({ error: 'Xonadon topilmadi.' });
    if (typeof description !== 'string' || description.trim().length < 5) {
      return res.status(400).json({ error: 'Shikoyat matni kamida 5 ta belgidan iborat bo‘lishi kerak.' });
    }

    const complaint = {
      id: `cmp-${Date.now()}`,
      householdId: hh.id,
      category: typeof category === 'string' && category.trim() ? category.trim().slice(0, 60) : 'Xizmat sifati',
      description: description.trim().slice(0, 500),
      status: 'Ochiq' as const,
      createdAt: new Date().toISOString(),
      source: 'HAQIQIY' as const,
    };
    state.complaints.unshift(complaint);
    pushNotification(state, {
      targetRole: 'admin',
      title: 'Yangi aholi shikoyati',
      message: `${hh.ownerName} (${complaint.category}): ${complaint.description.slice(0, 90)}`,
      relatedId: complaint.id,
    });

    const saved = saveSession(state);
    res.status(201).json(buildPayload(saved));
  });

  // 3. AI Dispatcher endpoints
  app.post('/api/dispatcher/plan', async (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);

    // Regenerate recurring mandatory obligations before planning
    regenerateRecurringObligations(state, Date.now());

    // Clear previous unapproved 'Taklif' proposals before re-generating cleanly
    const removedProposalIds = new Set(
      state.routes.filter((r) => r.status === 'Taklif').map((r) => r.id)
    );
    state.routes = state.routes.filter((r) => r.status !== 'Taklif');
    if (removedProposalIds.size > 0) {
      for (const r of state.routes) {
        if (r.breakdownInfo?.proposedRecoveryRouteIds?.length) {
          r.breakdownInfo.proposedRecoveryRouteIds = r.breakdownInfo.proposedRecoveryRouteIds.filter(
            (pid) => !removedProposalIds.has(pid)
          );
        }
      }
    }

    const preferredVehicleId =
      typeof req.body?.preferredVehicleId === 'string' ? req.body.preferredVehicleId : undefined;
    const includeScheduledHouseholds =
      typeof req.body?.includeScheduledHouseholds === 'boolean'
        ? req.body.includeScheduledHouseholds
        : true;

    const plan = generateCapacityAwareRoutes(state, {
      preferredVehicleId,
      includeScheduledHouseholds,
    });

    if (plan.proposedRoutes.length === 0) {
      state.lastAiSummary = {
        generatedAt: new Date().toISOString(),
        provider: 'Deterministik',
        headline: 'Yangi reys talab qilinmadi',
        summary: plan.warnings[0] ?? 'Barcha joriy majburiyatlar rejalashtirilgan.',
        riskAlerts: plan.warnings,
        efficiencyTip: 'Yangi aholi yoki biznes so‘rovlari kelganda qayta rejalashtiring.',
        geminiError: null,
      };
      const saved = saveSession(state);
      return res.json({ plan, ...buildPayload(saved) });
    }

    const geminiResult = await analyzeDispatchPlanWithGemini(state, plan);

    if (geminiResult.ok) {
      const noteMap = new Map(geminiResult.routeNotes.map((n) => [n.routeCode, n.rationale]));
      for (const route of plan.proposedRoutes) {
        route.aiProvider = 'Gemini';
        const customNote = noteMap.get(route.code);
        if (customNote) {
          route.aiRationale = customNote;
        }
        route.aiRiskAlerts = geminiResult.riskAlerts;
      }
      state.lastAiSummary = {
        generatedAt: new Date().toISOString(),
        provider: 'Gemini',
        headline: geminiResult.headline,
        summary: geminiResult.summary,
        riskAlerts: [...new Set([...plan.warnings, ...geminiResult.riskAlerts])],
        efficiencyTip: geminiResult.efficiencyTip,
        geminiError: null,
      };
    } else {
      for (const route of plan.proposedRoutes) {
        route.aiProvider = 'Deterministik';
        route.aiRiskAlerts = plan.warnings;
      }
      state.lastAiSummary = {
        generatedAt: new Date().toISOString(),
        provider: 'Deterministik',
        headline: 'Deterministik reja tayyorlandi (Gemini zaxira rejimi)',
        summary: `${plan.proposedRoutes.length} ta reys sig‘im cheklovi va majburiy muddatlar asosida deterministik algoritm bilan hisoblandi.`,
        riskAlerts: plan.warnings,
        efficiencyTip: 'Bir ko‘cha sig‘imdan oshganda poligonda yuk tushirishni reyslar orasida bajaring.',
        geminiError: geminiResult.errorMessage,
      };
    }

    state.routes = [...plan.proposedRoutes, ...state.routes];
    appendAuditLog(state, {
      actorRole: 'dispetcher',
      action: 'AI_PLAN_GENERATED',
      entityType: 'marshrut',
      entityId: plan.proposedRoutes[0]?.id ?? 'plan',
      newStatus: 'Taklif',
      summaryUz: `${plan.proposedRoutes.length} ta taklif reysi yaratildi (${geminiResult.ok ? 'Gemini AI tahlili' : 'Deterministik zaxira'}). Dispetcher tasdig‘i kutilmoqda.`,
    });
    const saved = saveSession(state);
    res.json({ plan, geminiResult, ...buildPayload(saved) });
  });

  // Virtual AI Dispatcher Copilot (Function Calling + Deterministic Tools + Approval Gate)
  app.post('/api/dispatcher/copilot', async (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (prompt.length < 2 || prompt.length > 600) {
      return res.status(400).json({ error: 'So‘rov matni 2 dan 600 ta belgigacha bo‘lishi kerak.' });
    }

    const userMsg = {
      id: `cpl-u-${Date.now()}`,
      role: 'user' as const,
      text: prompt,
      createdAt: new Date().toISOString(),
      provider: 'Deterministik' as const,
    };

    const assistantMsg = await runVirtualDispatcherCopilot(state, prompt);
    state.copilotHistory = [...state.copilotHistory, userMsg, assistantMsg].slice(-20);

    const saved = saveSession(state);
    res.json({ message: assistantMsg, ...buildPayload(saved) });
  });

  app.post('/api/routes/:id/approve', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const route = state.routes.find((r) => r.id === req.params.id);
    if (!route) return res.status(404).json({ error: 'Marshrut topilmadi.' });
    if (route.status !== 'Taklif') {
      return res.status(400).json({ error: 'Faqat taklif holatidagi marshrutni tasdiqlash mumkin.' });
    }

    const vehicle = state.vehicles.find((v) => v.id === route.vehicleId);
    if (!vehicle) return res.status(400).json({ error: 'Biriktirilgan texnika topilmadi.' });
    if (vehicle.status === 'Buzilgan' || vehicle.status === 'Tamirda') {
      return res.status(400).json({ error: `${vehicle.plateNumber} nosoz holatda. Boshqa texnika tanlang.` });
    }
    const assignedDriver = route.driverId
      ? state.drivers.find((d) => d.id === route.driverId)
      : vehicle.driverId
        ? state.drivers.find((d) => d.id === vehicle.driverId)
        : undefined;
    if (assignedDriver && assignedDriver.availability === 'DamOlishda') {
      return res.status(400).json({
        error: `Haydovchi ${assignedDriver.fullName} dam olishda. Tasdiqlashdan oldin boshqa haydovchi biriktiring.`,
      });
    }
    if (route.totalEstimatedKg > vehicle.capacityKg) {
      return res.status(400).json({
        error: `Marshrut yuklamasi (${route.totalEstimatedKg} kg) mashina sig‘imidan (${vehicle.capacityKg} kg) katta!`,
      });
    }
    // Geographic coverage check for regular municipal routes (recovery routes may borrow neighboring backup trucks)
    if (!route.recoveryForRouteId && vehicle.assignedMahallaIds.length > 0 && route.stops.length > 0) {
      const hasUncoveredMahalla = route.stops.some(
        (s) => !vehicle.assignedMahallaIds.includes(s.mahallaId)
      );
      if (hasUncoveredMahalla) {
        return res.status(400).json({
          error: `${vehicle.plateNumber} texnikasi ushbu marshrutdagi barcha mahallalarga biriktirilmagan. Avtopark bo‘limidan hududni kengaytiring yoki mos mashina tanlang.`,
        });
      }
    }

    route.status = 'Tasdiqlangan';
    route.approvedAt = new Date().toISOString();
    if (vehicle.status === 'Zaxira') {
      vehicle.status = 'Faol';
    }

    // Resolve any matching unresolved urgentQueue items covered by this approved route
    const coveredTargets = new Set(route.stops.map((s) => `${s.kind}:${s.targetId}`));
    for (const u of state.urgentQueue) {
      if (!u.resolvedRouteId && coveredTargets.has(`${u.kind}:${u.targetId}`)) {
        u.resolvedRouteId = route.id;
      }
    }

    // If this approved route is a breakdown recovery proposal, mark source route reassigned
    if (route.recoveryForRouteId) {
      const broken = state.routes.find((r) => r.id === route.recoveryForRouteId);
      if (broken?.breakdownInfo && !broken.breakdownInfo.reassignedRouteId) {
        broken.breakdownInfo.reassignedRouteId = route.id;
      }
    }

    for (const stop of route.stops) {
      if (stop.requestId) {
        const reqItem = state.requests.find((r) => r.id === stop.requestId);
        if (reqItem && reqItem.status === 'Kutilmoqda') {
          reqItem.status = 'Rejalashtirilgan';
          reqItem.assignedRouteId = route.id;
        }
        pushNotification(state, {
          targetRole: 'aholi',
          householdId: stop.targetId,
          title: route.recoveryForRouteId ? 'Zaxira mashina tasdiqlandi' : 'Marshrut tasdiqlandi',
          message: `So‘rovingiz ${route.code} reysiga (${vehicle.plateNumber}) kiritildi. Tez orada haydovchi yetib boradi.`,
          relatedId: route.id,
        });
      }
    }

    pushNotification(state, {
      targetRole: 'haydovchi',
      title: 'Yangi tasdiqlangan reys',
      message: `${route.code}: ${route.title} (${route.totalEstimatedKg.toLocaleString('uz-UZ')} kg) — ${vehicle.plateNumber} uchun tasdiqlandi.`,
      relatedId: route.id,
    });
    appendAuditLog(state, {
      actorRole: 'dispetcher',
      action: 'ROUTE_APPROVED',
      entityType: 'marshrut',
      entityId: route.id,
      previousStatus: 'Taklif',
      newStatus: 'Tasdiqlangan',
      summaryUz: `${route.code} (${route.stops.length} ta nuqta, ${route.totalEstimatedKg} kg) ${vehicle.plateNumber} uchun tasdiqlandi.`,
    });

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  app.patch('/api/routes/:id', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const route = state.routes.find((r) => r.id === req.params.id);
    if (!route) return res.status(404).json({ error: 'Marshrut topilmadi.' });
    if (route.status !== 'Taklif' && route.status !== 'Tasdiqlangan') {
      return res.status(400).json({ error: 'Faqat taklif yoki tasdiqlangan marshrutni tahrirlash mumkin.' });
    }

    const { vehicleId, driverId, title, removeStopId } = req.body ?? {};
    if (typeof title === 'string' && title.trim()) {
      route.title = title.trim().slice(0, 120);
    }

    if (typeof removeStopId === 'string') {
      const removed = route.stops.find((s) => s.id === removeStopId);
      if (removed) {
        route.stops = route.stops.filter((s) => s.id !== removeStopId);
        route.totalEstimatedKg = route.stops.reduce((sum, s) => sum + s.estimatedKg, 0);
        // Preserve original deadline on removed request
        if (removed.requestId) {
          const reqItem = state.requests.find((r) => r.id === removed.requestId);
          if (reqItem) {
            reqItem.status = 'Kutilmoqda';
            reqItem.assignedRouteId = null;
          }
        }
      }
    }

    if (typeof vehicleId === 'string') {
      const veh = state.vehicles.find((v) => v.id === vehicleId);
      if (!veh) return res.status(400).json({ error: 'Tanlangan mashina topilmadi.' });
      if (veh.status === 'Buzilgan' || veh.status === 'Tamirda') {
        return res.status(400).json({ error: 'Nosoz mashinani marshrutga biriktirib bo‘lmaydi.' });
      }
      if (route.totalEstimatedKg > veh.capacityKg) {
        return res.status(400).json({
          error: `Tanlangan mashina sig‘imi (${veh.capacityKg} kg) marshrut yuklamasidan (${route.totalEstimatedKg} kg) kichik.`,
        });
      }
      route.vehicleId = veh.id;
      route.estimatedFuelL = Number(
        ((route.estimatedDistanceKm * veh.fuelConsumptionPer100Km) / 100).toFixed(2)
      );
      if (!driverId && veh.driverId) {
        route.driverId = veh.driverId;
      }
    }

    if (typeof driverId === 'string') {
      const drv = state.drivers.find((d) => d.id === driverId);
      if (!drv) return res.status(400).json({ error: 'Haydovchi topilmadi.' });
      if (drv.availability === 'DamOlishda') {
        return res.status(400).json({ error: `Haydovchi ${drv.fullName} dam olishda.` });
      }
      route.driverId = drv.id;
    }

    appendAuditLog(state, {
      actorRole: 'dispetcher',
      action: 'ROUTE_EDITED',
      entityType: 'marshrut',
      entityId: route.id,
      previousStatus: route.status,
      newStatus: route.status,
      summaryUz: `${route.code} marshruti tahrirlandi (${route.stops.length} ta nuqta, ${route.totalEstimatedKg} kg).`,
    });

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  app.post('/api/routes/:id/reject', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const route = state.routes.find((r) => r.id === req.params.id);
    if (!route) return res.status(404).json({ error: 'Marshrut topilmadi.' });
    if (route.status !== 'Taklif') {
      return res.status(400).json({ error: 'Faqat taklif holatidagi marshrutni rad etish mumkin.' });
    }

    route.status = 'RadEtilgan';
    if (route.recoveryForRouteId) {
      const broken = state.routes.find((r) => r.id === route.recoveryForRouteId);
      if (broken?.breakdownInfo?.proposedRecoveryRouteIds?.length) {
        broken.breakdownInfo.proposedRecoveryRouteIds = broken.breakdownInfo.proposedRecoveryRouteIds.filter(
          (pid) => pid !== route.id
        );
      }
    }
    for (const stop of route.stops) {
      if (stop.requestId) {
        const reqItem = state.requests.find((r) => r.id === stop.requestId);
        if (reqItem && reqItem.status === 'Rejalashtirilgan') {
          reqItem.status = 'Kutilmoqda';
          reqItem.assignedRouteId = null;
        }
      }
    }

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  // 4. Driver (Haydovchi) endpoints
  app.post('/api/driver/routes/:id/start', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const route = state.routes.find((r) => r.id === req.params.id);
    if (!route) return res.status(404).json({ error: 'Reys topilmadi.' });
    if (route.status !== 'Tasdiqlangan') {
      return res.status(400).json({ error: 'Faqat tasdiqlangan reysni boshlash mumkin.' });
    }

    const vehicle = state.vehicles.find((v) => v.id === route.vehicleId);
    if (!vehicle) return res.status(400).json({ error: 'Texnika topilmadi.' });
    if (vehicle.status === 'Buzilgan' || vehicle.status === 'Tamirda') {
      return res.status(400).json({ error: 'Mashina nosoz holatda. Reysni boshlab bo‘lmaydi.' });
    }

    // Prevent concurrent overlapping active trips for the same vehicle or same driver
    const activeVehicleRoute = state.routes.find(
      (r) => r.id !== route.id && r.vehicleId === vehicle.id && r.status === 'Jarayonda'
    );
    if (activeVehicleRoute) {
      return res.status(409).json({
        error: `${vehicle.plateNumber} mashinasi hozir ${activeVehicleRoute.code} reysini bajarmoqda. Bir vaqtda ikkita faol reysga ruxsat etilmaydi.`,
      });
    }

    const driver = state.drivers.find((d) => d.id === route.driverId);
    if (driver) {
      if (driver.availability === 'DamOlishda') {
        return res.status(400).json({
          error: `Haydovchi ${driver.fullName} dam olishda. Reysni boshlashdan oldin boshqa haydovchi tayinlang.`,
        });
      }
      const activeDriverRoute = state.routes.find(
        (r) => r.id !== route.id && r.driverId === driver.id && r.status === 'Jarayonda'
      );
      if (activeDriverRoute) {
        return res.status(409).json({
          error: `Haydovchi ${driver.fullName} hozir ${activeDriverRoute.code} faol reysida. Avval joriy reysni yakunlang.`,
        });
      }
    }

    if (vehicle.isFull || vehicle.currentLoadKg + route.totalEstimatedKg > vehicle.capacityKg) {
      return res.status(400).json({
        error: `Mashinada ${vehicle.currentLoadKg} kg yuk qolgan. Keyingi reysni boshlashdan oldin "Yuk tushirildi" amalini bajaring.`,
      });
    }

    route.status = 'Jarayonda';
    route.startedAt = new Date().toISOString();
    if (driver) driver.availability = 'Reysdagi';

    appendAuditLog(state, {
      actorRole: 'haydovchi',
      action: 'ROUTE_STARTED',
      entityType: 'marshrut',
      entityId: route.id,
      previousStatus: 'Tasdiqlangan',
      newStatus: 'Jarayonda',
      summaryUz: `${route.code} reysi ${vehicle.plateNumber} (${driver?.fullName ?? 'Haydovchi'}) bilan boshlandi.`,
    });

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  app.post('/api/driver/routes/:id/stops/:stopId/collect', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const route = state.routes.find((r) => r.id === req.params.id);
    if (!route) return res.status(404).json({ error: 'Reys topilmadi.' });
    if (route.status !== 'Jarayonda') {
      return res.status(400).json({ error: 'Avval "Reysni boshlash" tugmasini bosing.' });
    }

    const stop = route.stops.find((s) => s.id === req.params.stopId);
    if (!stop) return res.status(404).json({ error: 'Nuqta topilmadi.' });
    if (stop.status !== 'Kutilmoqda') {
      return res.status(400).json({ error: 'Ushbu nuqta allaqachon qayta ishlangan.' });
    }

    const vehicle = state.vehicles.find((v) => v.id === route.vehicleId);
    if (!vehicle) return res.status(400).json({ error: 'Texnika topilmadi.' });

    const actualKgRaw = req.body?.actualKg !== undefined ? Number(req.body.actualKg) : stop.estimatedKg;
    if (!Number.isFinite(actualKgRaw) || actualKgRaw <= 0) {
      return res.status(400).json({ error: 'Haqiqiy vazn musbat son bo‘lishi kerak.' });
    }
    const actualKg = Math.round(actualKgRaw);

    const loadCheck = canLoadStopOnVehicle(vehicle, actualKg);
    if (!loadCheck.allowed) {
      return res.status(409).json({
        error: `Ortiqcha yuklash taqiqlangan! Bo‘sh sig‘im: ${loadCheck.remainingCapacityKg} kg, joriy nuqta: ${actualKg} kg. Avval "Mashina to‘ldi" va "Yuk tushirildi" amalini bajaring.`,
      });
    }

    const nowIso = new Date().toISOString();
    stop.status = 'Olindi';
    stop.actualKg = actualKg;
    stop.completedAt = nowIso;
    stop.measurementSource = 'HAYDOVCHI_KIRITGAN';

    vehicle.currentLoadKg += actualKg;
    if (vehicle.currentLoadKg >= vehicle.capacityKg * 0.98) {
      vehicle.isFull = true;
    }

    route.totalActualKg = route.stops
      .filter((s) => s.status === 'Olindi')
      .reduce((sum, s) => sum + (s.actualKg ?? s.estimatedKg), 0);

    if (stop.kind === 'xonadon') {
      const hh = state.households.find((h) => h.id === stop.targetId);
      if (hh) {
        hh.lastCollectedAt = nowIso;
        hh.requiresPickup = false;
        // Advance legal deadline ONLY on verified actual collection (VMQ 95/648)
        hh.mandatoryDeadline = computeNextDeadlineAfterActualCollection(
          hh,
          Date.now(),
          state.legalComplianceConfig
        );
      }
      if (stop.requestId) {
        const reqItem = state.requests.find((r) => r.id === stop.requestId);
        if (reqItem) {
          reqItem.status = 'YigibOlingan';
          reqItem.actualCollectedKg = actualKg;
          reqItem.collectedAt = nowIso;
          reqItem.measurementSource = 'HAYDOVCHI_KIRITGAN';
        }
      } else {
        // Ensure resident can confirm collection even if stop came from mandatory schedule
        const existingReq = state.requests.find(
          (r) => r.householdId === stop.targetId && (r.status === 'Rejalashtirilgan' || r.status === 'Kutilmoqda')
        );
        if (existingReq) {
          existingReq.status = 'YigibOlingan';
          existingReq.actualCollectedKg = actualKg;
          existingReq.collectedAt = nowIso;
          existingReq.assignedRouteId = route.id;
          existingReq.measurementSource = 'HAYDOVCHI_KIRITGAN';
          stop.requestId = existingReq.id;
        } else {
          const createdReq = {
            id: `req-sch-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            householdId: stop.targetId,
            mahallaId: stop.mahallaId,
            streetId: stop.streetId,
            estimatedKg: stop.estimatedKg,
            quantityLabel: `${actualKg} kg (jadval yig‘imi)`,
            notes: `${route.code} reysi bo‘yicha yig‘ib olindi`,
            status: 'YigibOlingan' as const,
            mandatoryDeadline: stop.mandatoryDeadline,
            createdAt: nowIso,
            assignedRouteId: route.id,
            collectedAt: nowIso,
            actualCollectedKg: actualKg,
            source: 'HAQIQIY' as const,
            measurementSource: 'HAYDOVCHI_KIRITGAN' as const,
          };
          state.requests.unshift(createdReq);
          stop.requestId = createdReq.id;
        }
      }
      pushNotification(state, {
        targetRole: 'aholi',
        householdId: stop.targetId,
        title: 'Chiqindi olib ketildi',
        message: `${vehicle.plateNumber} mashinasi ${actualKg} kg chiqindini olib ketdi. Iltimos, shaxsiy kabinetingizda yig‘imni tasdiqlang.`,
        relatedId: stop.requestId ?? route.id,
      });
    } else if (stop.kind === 'biznes') {
      const contract = state.contracts.find((c) => c.id === stop.targetId);
      if (contract) {
        contract.lastCollectedAt = nowIso;
        contract.requiresPickup = false;
        const nextDays =
          contract.serviceFrequency === 'HarKuni'
            ? 1
            : contract.serviceFrequency === 'Haftada3Marta'
              ? 2
              : 3;
        contract.nextMandatoryDeadline = new Date(
          Date.now() + nextDays * 24 * 3600 * 1000
        ).toISOString();
      }
    }

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  app.post('/api/driver/routes/:id/stops/:stopId/no-waste', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const route = state.routes.find((r) => r.id === req.params.id);
    if (!route) return res.status(404).json({ error: 'Reys topilmadi.' });
    if (route.status !== 'Jarayonda') {
      return res.status(400).json({ error: 'Avval reysni boshlang.' });
    }
    const stop = route.stops.find((s) => s.id === req.params.stopId);
    if (!stop) return res.status(404).json({ error: 'Nuqta topilmadi.' });
    if (stop.status !== 'Kutilmoqda') {
      return res.status(400).json({ error: 'Ushbu nuqta allaqachon qayta ishlangan.' });
    }

    const nowIso = new Date().toISOString();
    stop.status = 'ChiqindiYoq';
    stop.actualKg = 0;
    stop.completedAt = nowIso;
    stop.notes = typeof req.body?.reason === 'string' && req.body.reason.trim()
      ? req.body.reason.trim().slice(0, 180)
      : 'Manzilda chiqindi chiqarilmagan';

    if (stop.kind === 'xonadon') {
      const hh = state.households.find((h) => h.id === stop.targetId);
      // Legal invariant (VMQ 95/648): NEVER reset mandatoryDeadline or lastCollectedAt for an unvisited / uncollected household
      if (hh) {
        hh.requiresPickup = false;
      }
      if (stop.requestId) {
        const reqItem = state.requests.find((r) => r.id === stop.requestId);
        if (reqItem) reqItem.status = 'BekorQilingan';
      }
      pushNotification(state, {
        targetRole: 'aholi',
        householdId: stop.targetId,
        title: 'Manzilda chiqindi topilmadi',
        message: `Haydovchi ${route.code} reysi bo‘yicha kelganida chiqindi chiqarilmaganligi qayd etildi. Qonuniy xizmat muddati o‘zgartirilmadi.`,
        relatedId: route.id,
      });
    }

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  app.post('/api/driver/vehicles/:id/full', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const vehicle = state.vehicles.find((v) => v.id === req.params.id);
    if (!vehicle) return res.status(404).json({ error: 'Texnika topilmadi.' });

    vehicle.isFull = true;
    pushNotification(state, {
      targetRole: 'dispetcher',
      title: 'Mashina to‘ldi',
      message: `${vehicle.plateNumber} (${vehicle.currentLoadKg.toLocaleString('uz-UZ')} / ${vehicle.capacityKg.toLocaleString('uz-UZ')} kg) to‘lganligi qayd etildi. Poligonda yuk tushirish kutilmoqda.`,
      relatedId: vehicle.id,
    });

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  app.post('/api/driver/vehicles/:id/unload', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const vehicle = state.vehicles.find((v) => v.id === req.params.id);
    if (!vehicle) return res.status(404).json({ error: 'Texnika topilmadi.' });

    const unloadedKg =
      req.body?.unloadedKg !== undefined && Number(req.body.unloadedKg) > 0
        ? Math.round(Number(req.body.unloadedKg))
        : vehicle.currentLoadKg;

    const facilityName =
      typeof req.body?.facilityName === 'string' && req.body.facilityName.trim()
        ? req.body.facilityName.trim().slice(0, 120)
        : 'Toshkent Maxsustrans markaziy poligoni';

    const unloadEvent = {
      id: `unl-${Date.now()}`,
      timestamp: new Date().toISOString(),
      unloadedKg,
      facilityName,
      recordedByDriverId: vehicle.driverId ?? 'drv-unknown',
      measurementType: 'HAQIQIY' as const,
    };

    const activeRoute = state.routes.find(
      (r) => r.vehicleId === vehicle.id && (r.status === 'Jarayonda' || r.status === 'Tasdiqlangan')
    );
    if (activeRoute) {
      activeRoute.unloadEvents.push(unloadEvent);
    }

    vehicle.totalUnloadedKg += unloadedKg;
    vehicle.currentLoadKg = 0;
    vehicle.isFull = false;

    pushNotification(state, {
      targetRole: 'dispetcher',
      title: 'Yuk tushirildi',
      message: `${vehicle.plateNumber} — ${unloadedKg.toLocaleString('uz-UZ')} kg chiqindini "${facilityName}" punktiga tushirdi. Keyingi reysga tayyor.`,
      relatedId: vehicle.id,
    });

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  app.post('/api/driver/routes/:id/breakdown', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const route = state.routes.find((r) => r.id === req.params.id);
    if (!route) return res.status(404).json({ error: 'Reys topilmadi.' });
    if (route.status !== 'Jarayonda' && route.status !== 'Tasdiqlangan') {
      return res.status(400).json({ error: 'Faqat tasdiqlangan yoki jarayondagi reys uchun nosozlik qayd etish mumkin.' });
    }

    const vehicle = state.vehicles.find((v) => v.id === route.vehicleId);
    if (!vehicle) return res.status(400).json({ error: 'Texnika topilmadi.' });

    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 200)
        : 'Gidravlik press yoki dvigatel texnik nosozligi';

    vehicle.status = 'Buzilgan';
    const driver = state.drivers.find((d) => d.id === route.driverId);
    if (driver) driver.availability = 'Bosh';

    const completedStops = route.stops.filter((s) => s.status === 'Olindi' || s.status === 'ChiqindiYoq');
    const remainingStops = route.stops.filter((s) => s.status === 'Kutilmoqda');
    const remainingWeightKg = remainingStops.reduce((sum, s) => sum + s.estimatedKg, 0);

    // Preserve unfinished obligations with their ORIGINAL mandatoryDeadline
    for (const rem of remainingStops) {
      rem.status = 'Bajarilmadi';
      rem.notes = `Texnik nosozlik sababli saqlangan (${route.code})`;
      if (rem.kind === 'xonadon') {
        const hh = state.households.find((h) => h.id === rem.targetId);
        if (hh) {
          hh.requiresPickup = true;
          hh.mandatoryDeadline = rem.mandatoryDeadline;
        }
        if (rem.requestId) {
          const reqItem = state.requests.find((r) => r.id === rem.requestId);
          if (reqItem) {
            reqItem.status = 'Kutilmoqda';
            reqItem.assignedRouteId = null;
            reqItem.preservedFromRouteId = route.id;
            reqItem.mandatoryDeadline = rem.mandatoryDeadline;
          }
        } else {
          // Reuse existing pending request for this household if present, otherwise create preserved record
          const existingPending = state.requests.find(
            (r) => r.householdId === rem.targetId && (r.status === 'Kutilmoqda' || r.status === 'Rejalashtirilgan')
          );
          if (existingPending) {
            existingPending.status = 'Kutilmoqda';
            existingPending.assignedRouteId = null;
            existingPending.preservedFromRouteId = route.id;
            existingPending.mandatoryDeadline = rem.mandatoryDeadline;
            rem.requestId = existingPending.id;
          } else {
            const presReq = {
              id: `req-pres-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              householdId: rem.targetId,
              mahallaId: rem.mahallaId,
              streetId: rem.streetId,
              estimatedKg: rem.estimatedKg,
              quantityLabel: `${rem.estimatedKg} kg (saqlangan)`,
              notes: `${route.code} reysidagi texnik nosozlikdan saqlangan majburiyat`,
              status: 'Kutilmoqda' as const,
              mandatoryDeadline: rem.mandatoryDeadline,
              createdAt: new Date().toISOString(),
              preservedFromRouteId: route.id,
              source: 'HAQIQIY' as const,
            };
            state.requests.unshift(presReq);
            rem.requestId = presReq.id;
          }
        }
      } else if (rem.kind === 'biznes') {
        const contract = state.contracts.find((c) => c.id === rem.targetId);
        if (contract) {
          contract.requiresPickup = true;
          contract.nextMandatoryDeadline = rem.mandatoryDeadline;
        }
      }
    }

    const recoveryPlan = buildBreakdownRecoveryProposals(state, route);
    const notifiedHouseholdIds = new Set<string>();

    // Notify EVERY affected household on the broken route (no artificial 15-household cap)
    for (const rem of remainingStops) {
      if (rem.kind === 'xonadon' && !notifiedHouseholdIds.has(rem.targetId)) {
        notifiedHouseholdIds.add(rem.targetId);
        pushNotification(state, {
          targetRole: 'aholi',
          householdId: rem.targetId,
          title: 'Xizmat jadvali yangilandi (texnik nosozlik)',
          message: `${vehicle.plateNumber} mashinasidagi texnik nosozlik sababli ${route.code} reysi zaxira texnikaga o‘tkazilmoqda. Asl majburiy muddatingiz saqlanib qoldi.`,
          relatedId: route.id,
        });
      }
    }

    // Also inspect & recover ALL other future approved ('Tasdiqlangan') trips assigned to this broken vehicle!
    const affectedFutureRoutes = state.routes.filter(
      (r) => r.id !== route.id && r.vehicleId === vehicle.id && r.status === 'Tasdiqlangan'
    );
    const extraRecoveryRoutes: RoutePlan[] = [];
    const extraUrgentItems: AppState['urgentQueue'] = [];

    for (const futureRoute of affectedFutureRoutes) {
      const fRemaining = futureRoute.stops.filter((s) => s.status === 'Kutilmoqda');
      for (const rem of fRemaining) {
        rem.status = 'Bajarilmadi';
        rem.notes = `Asosiy texnika (${vehicle.plateNumber}) nosozligi sababli saqlangan (${futureRoute.code})`;
        if (rem.kind === 'xonadon') {
          const hh = state.households.find((h) => h.id === rem.targetId);
          if (hh) {
            hh.requiresPickup = true;
            hh.mandatoryDeadline = rem.mandatoryDeadline;
          }
          if (rem.requestId) {
            const rq = state.requests.find((r) => r.id === rem.requestId);
            if (rq) {
              rq.status = 'Kutilmoqda';
              rq.assignedRouteId = null;
              rq.preservedFromRouteId = futureRoute.id;
              rq.mandatoryDeadline = rem.mandatoryDeadline;
            }
          }
          if (!notifiedHouseholdIds.has(rem.targetId)) {
            notifiedHouseholdIds.add(rem.targetId);
            pushNotification(state, {
              targetRole: 'aholi',
              householdId: rem.targetId,
              title: 'Rejalashtirilgan reys zaxiraga o‘tkazilmoqda',
              message: `${vehicle.plateNumber} nosozligi sababli navbatdagi ${futureRoute.code} reysi zaxira texnikaga qayta biriktirilmoqda. Asl muddatingiz saqlandi.`,
              relatedId: futureRoute.id,
            });
          }
        } else if (rem.kind === 'biznes') {
          const cnt = state.contracts.find((c) => c.id === rem.targetId);
          if (cnt) {
            cnt.requiresPickup = true;
            cnt.nextMandatoryDeadline = rem.mandatoryDeadline;
          }
        }
      }
      const futureRecovery = buildBreakdownRecoveryProposals(state, futureRoute);
      extraRecoveryRoutes.push(...futureRecovery.proposedRecoveryRoutes);
      extraUrgentItems.push(...futureRecovery.urgentQueueItems);

      futureRoute.status = 'Buzilgan';
      futureRoute.breakdownInfo = {
        reportedAt: new Date().toISOString(),
        reason: `${vehicle.plateNumber} mashinasining ${route.code} reysidagi nosozligi tufayli to‘xtatildi`,
        preservedStopCount: 0,
        remainingStopCount: fRemaining.length,
        remainingWeightKg: fRemaining.reduce((sum, s) => sum + s.estimatedKg, 0),
        recommendedVehicleIds: futureRecovery.recommendations.map((r) => r.vehicle.id),
        proposedRecoveryRouteIds: futureRecovery.proposedRecoveryRoutes.map((r) => r.id),
        affectedHouseholdsNotifiedCount: fRemaining.filter((s) => s.kind === 'xonadon').length,
        placedInUrgentQueueCount: futureRecovery.urgentQueueItems.length,
      };
    }

    const allProposedRecovery = [...recoveryPlan.proposedRecoveryRoutes, ...extraRecoveryRoutes];
    const allUrgentItems = [...recoveryPlan.urgentQueueItems, ...extraUrgentItems];

    // Add multi-trip proposed recovery routes (requiring dispatcher approval!) OR place in urgent queue
    if (allProposedRecovery.length > 0) {
      state.routes = [...allProposedRecovery, ...state.routes];
    }
    if (allUrgentItems.length > 0) {
      const existingUnresolvedKeys = new Set(
        state.urgentQueue.filter((u) => !u.resolvedRouteId).map((u) => `${u.kind}:${u.targetId}`)
      );
      const freshUrgent = allUrgentItems.filter(
        (u) => !existingUnresolvedKeys.has(`${u.kind}:${u.targetId}`)
      );
      if (freshUrgent.length > 0) {
        state.urgentQueue = [...freshUrgent, ...state.urgentQueue];
      }
    }

    const notifiedHouseholdsCount = notifiedHouseholdIds.size;

    route.status = 'Buzilgan';
    route.breakdownInfo = {
      reportedAt: new Date().toISOString(),
      reason,
      preservedStopCount: completedStops.length,
      remainingStopCount: remainingStops.length,
      remainingWeightKg,
      recommendedVehicleIds: recoveryPlan.recommendations.map((r) => r.vehicle.id),
      proposedRecoveryRouteIds: recoveryPlan.proposedRecoveryRoutes.map((r) => r.id),
      affectedHouseholdsNotifiedCount: notifiedHouseholdsCount,
      placedInUrgentQueueCount: allUrgentItems.length,
    };

    pushNotification(state, {
      targetRole: 'dispetcher',
      title: `Texnika buzildi: ${vehicle.plateNumber}`,
      message: `${completedStops.length} ta bajarilgan nuqta saqlandi, ${notifiedHouseholdsCount} ta xonadon to‘liq ogohlantirildi${affectedFutureRoutes.length > 0 ? `, +${affectedFutureRoutes.length} ta keyingi tasdiqlangan reys qayta taqsimlandi` : ''}. ${recoveryPlan.summaryMessage}`,
      relatedId: route.id,
    });
    appendAuditLog(state, {
      actorRole: 'haydovchi',
      action: 'BREAKDOWN_REPORTED',
      entityType: 'marshrut',
      entityId: route.id,
      previousStatus: 'Jarayonda',
      newStatus: 'Buzilgan',
      summaryUz: `${vehicle.plateNumber} buzildi: ${completedStops.length} bajarilgan nuqta saqlandi, ${notifiedHouseholdsCount} xonadon ogohlantirildi, ${affectedFutureRoutes.length} keyingi reys qayta ishlandi, ${allProposedRecovery.length} zaxira reys taklif qilindi.`,
    });

    const saved = saveSession(state);
    res.json({
      recommendations: recoveryPlan.recommendations,
      recoveryPlan,
      affectedFutureRoutesCount: affectedFutureRoutes.length,
      notifiedHouseholdsCount,
      ...buildPayload(saved),
    });
  });

  app.post('/api/driver/routes/:id/reassign', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const brokenRoute = state.routes.find((r) => r.id === req.params.id);
    if (!brokenRoute || !brokenRoute.breakdownInfo) {
      return res.status(404).json({ error: 'Buzilgan reys topilmadi.' });
    }
    if (brokenRoute.breakdownInfo.reassignedRouteId) {
      return res.status(400).json({ error: 'Ushbu reys qolgan nuqtalari allaqachon zaxira mashinaga o‘tkazilgan.' });
    }

    const targetVehicleId = req.body?.vehicleId as string;
    const altVehicle = state.vehicles.find((v) => v.id === targetVehicleId);
    if (!altVehicle || altVehicle.status === 'Buzilgan' || altVehicle.status === 'Tamirda') {
      return res.status(400).json({ error: 'Tanlangan zaxira mashina ishchi holatda emas.' });
    }

    // Remove any older unapproved recovery proposals for this broken route before generating fresh ones
    state.routes = state.routes.filter(
      (r) => !(r.status === 'Taklif' && r.recoveryForRouteId === brokenRoute.id)
    );

    const recovery = buildBreakdownRecoveryProposals(state, brokenRoute, altVehicle.id);
    if (recovery.proposedRecoveryRoutes.length === 0) {
      return res.status(400).json({
        error: 'Zaxira mashinada bo‘sh sig‘im yetarli emas yoki qayta biriktirish uchun nuqta qolmagan.',
      });
    }

    const requireApproval = req.body?.requireApproval === true;
    const nowIso = new Date().toISOString();

    for (const recRoute of recovery.proposedRecoveryRoutes) {
      if (!requireApproval) {
        recRoute.status = 'Tasdiqlangan';
        recRoute.approvedAt = nowIso;
      }
      state.routes.unshift(recRoute);
    }

    if (!requireApproval) {
      altVehicle.status = 'Faol';
      brokenRoute.breakdownInfo.reassignedRouteId = recovery.proposedRecoveryRoutes[0].id;
      for (const u of state.urgentQueue) {
        if (u.sourceRouteId === brokenRoute.id && !u.resolvedRouteId) {
          u.resolvedRouteId = recovery.proposedRecoveryRoutes[0].id;
        }
      }
      pushNotification(state, {
        targetRole: 'haydovchi',
        title: 'Zaxira reys tayinlandi',
        message: `${altVehicle.plateNumber} uchun ${recovery.proposedRecoveryRoutes.length} ta tiklash reysi tasdiqlandi.`,
        relatedId: recovery.proposedRecoveryRoutes[0].id,
      });
    } else {
      brokenRoute.breakdownInfo.proposedRecoveryRouteIds = recovery.proposedRecoveryRoutes.map(
        (r) => r.id
      );
    }

    const saved = saveSession(state);
    res.json({ recovery, ...buildPayload(saved) });
  });

  app.post('/api/driver/routes/:id/complete', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const route = state.routes.find((r) => r.id === req.params.id);
    if (!route) return res.status(404).json({ error: 'Reys topilmadi.' });
    if (route.status !== 'Jarayonda') {
      return res.status(400).json({ error: 'Faqat jarayondagi reysni yakunlash mumkin.' });
    }

    const vehicle = state.vehicles.find((v) => v.id === route.vehicleId);
    if (
      route.requiresUnloadBeforeNextTrip &&
      vehicle &&
      vehicle.currentLoadKg > 0 &&
      route.unloadEvents.length === 0
    ) {
      return res.status(400).json({
        error: `Reysni yakunlashdan oldin ${vehicle.currentLoadKg} kg yukni poligonga tushirib, "Yuk tushirildi" tugmasini bosing.`,
      });
    }

    // Preserve any still-pending stops with their original deadlines!
    const unfinished = route.stops.filter((s) => s.status === 'Kutilmoqda');
    for (const u of unfinished) {
      u.status = 'Bajarilmadi';
      u.notes = 'Reys yakunlanganda tugallanmagan — asl muddat saqlandi';
      if (u.kind === 'xonadon') {
        const hh = state.households.find((h) => h.id === u.targetId);
        if (hh) {
          hh.requiresPickup = true;
          hh.mandatoryDeadline = u.mandatoryDeadline;
        }
        if (u.requestId) {
          const reqItem = state.requests.find((r) => r.id === u.requestId);
          if (reqItem && reqItem.status !== 'YigibOlingan' && reqItem.status !== 'Tasdiqlangan') {
            reqItem.status = 'Kutilmoqda';
            reqItem.assignedRouteId = null;
            reqItem.preservedFromRouteId = route.id;
            reqItem.mandatoryDeadline = u.mandatoryDeadline;
          }
        }
      }
    }

    route.status = 'Yakunlangan';
    route.completedAt = new Date().toISOString();
    route.totalActualKg = route.stops
      .filter((s) => s.status === 'Olindi')
      .reduce((sum, s) => sum + (s.actualKg ?? s.estimatedKg), 0);

    const driver = state.drivers.find((d) => d.id === route.driverId);
    if (driver) driver.availability = 'Bosh';
    if (vehicle) {
      vehicle.mileageKm = Math.round((vehicle.mileageKm ?? 0) + route.estimatedDistanceKm);
      vehicle.workingHours = Number(
        ((vehicle.workingHours ?? 0) + Math.max(0.5, route.estimatedDistanceKm / 22)).toFixed(1)
      );
    }

    pushNotification(state, {
      targetRole: 'admin',
      title: 'Reys yakunlandi',
      message: `${route.code} yakunlandi: ${route.totalActualKg.toLocaleString('uz-UZ')} kg haqiqiy chiqindi yig‘ildi. Tahlil hisobotlari yangilandi.`,
      relatedId: route.id,
    });

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  // 5. Fleet management endpoint
  app.patch('/api/fleet/vehicles/:id', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const vehicle = state.vehicles.find((v) => v.id === req.params.id);
    if (!vehicle) return res.status(404).json({ error: 'Texnika topilmadi.' });

    const { capacityKg, currentLoadKg, fuelConsumptionPer100Km, status, assignedMahallaIds, driverId } =
      req.body ?? {};

    if (capacityKg !== undefined) {
      const cap = Number(capacityKg);
      if (!Number.isFinite(cap) || cap < 500 || cap > 25000) {
        return res.status(400).json({ error: 'Sig‘im 500 kg dan 25 000 kg gacha bo‘lishi kerak.' });
      }
      vehicle.capacityKg = Math.round(cap);
    }
    if (currentLoadKg !== undefined) {
      const load = Number(currentLoadKg);
      if (!Number.isFinite(load) || load < 0 || load > vehicle.capacityKg) {
        return res.status(400).json({ error: 'Joriy yuklama 0 dan mashina sig‘imigacha bo‘lishi kerak.' });
      }
      vehicle.currentLoadKg = Math.round(load);
      vehicle.isFull = vehicle.currentLoadKg >= vehicle.capacityKg;
    }
    if (fuelConsumptionPer100Km !== undefined) {
      const fuel = Number(fuelConsumptionPer100Km);
      if (!Number.isFinite(fuel) || fuel < 5 || fuel > 80) {
        return res.status(400).json({ error: 'Yoqilg‘i sarfi 5 dan 80 L/100km gacha bo‘lishi kerak.' });
      }
      vehicle.fuelConsumptionPer100Km = Number(fuel.toFixed(1));
    }
    if (status && ['Faol', 'Zaxira', 'Buzilgan', 'Tamirda'].includes(status)) {
      vehicle.status = status as VehicleStatus;
    }
    if (Array.isArray(assignedMahallaIds)) {
      const validIds = assignedMahallaIds.filter((id) =>
        state.mahallas.some((m) => m.id === id)
      );
      vehicle.assignedMahallaIds = validIds;
    }
    if (driverId !== undefined) {
      if (driverId === null || driverId === '') {
        for (const d of state.drivers) {
          if (d.assignedVehicleId === vehicle.id) d.assignedVehicleId = null;
        }
        vehicle.driverId = null;
      } else {
        const drv = state.drivers.find((d) => d.id === String(driverId));
        if (!drv) return res.status(400).json({ error: 'Tanlangan haydovchi topilmadi.' });
        for (const d of state.drivers) {
          if (d.assignedVehicleId === vehicle.id && d.id !== drv.id) d.assignedVehicleId = null;
        }
        for (const v of state.vehicles) {
          if (v.driverId === drv.id && v.id !== vehicle.id) v.driverId = null;
        }
        vehicle.driverId = drv.id;
        drv.assignedVehicleId = vehicle.id;
      }
    }

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  // 6. Business (Biznes — YATT & MChJ) endpoints
  app.post('/api/businesses', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { legalType, name, stir, contactName, phone, mahallaId, streetId, address } = req.body ?? {};

    if (legalType !== 'YATT' && legalType !== 'MChJ') {
      return res.status(400).json({ error: 'Tashkiliy shakl YATT yoki MChJ bo‘lishi kerak.' });
    }
    if (typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ error: 'Korxona yoki YATT nomini kiriting.' });
    }
    if (typeof stir !== 'string' || !/^\d{9}$/.test(stir.trim())) {
      return res.status(400).json({ error: 'STIR raqami aniq 9 ta raqamdan iborat bo‘lishi kerak.' });
    }
    if (state.businesses.some((b) => b.stir === stir.trim())) {
      return res.status(409).json({ error: 'Ushbu STIR raqamiga ega korxona allaqachon ro‘yxatdan o‘tgan.' });
    }
    const street = state.streets.find((s) => s.id === streetId);
    const mahalla = state.mahallas.find((m) => m.id === (mahallaId || street?.mahallaId));
    if (!mahalla || !street) {
      return res.status(400).json({ error: 'Mahalla va ko‘chani tanlang.' });
    }

    const business = {
      id: `biz-${Date.now()}`,
      legalType: legalType as BusinessLegalType,
      name: name.trim().slice(0, 100),
      stir: stir.trim(),
      contactName: typeof contactName === 'string' && contactName.trim() ? contactName.trim().slice(0, 80) : 'Mas’ul vakil',
      phone: typeof phone === 'string' && phone.trim() ? phone.trim().slice(0, 30) : '+998 90 000 00 00',
      mahallaId: mahalla.id,
      streetId: street.id,
      address:
        typeof address === 'string' && address.trim()
          ? address.trim().slice(0, 160)
          : `${mahalla.name}, ${street.name}`,
      createdAt: new Date().toISOString(),
      source: 'HAQIQIY' as const,
    };

    state.businesses.unshift(business);
    pushNotification(state, {
      targetRole: 'admin',
      title: 'Yangi biznes ro‘yxatdan o‘tdi',
      message: `${business.name} (${business.legalType}, STIR: ${business.stir}) tizimga qo‘shildi.`,
      relatedId: business.id,
    });

    const saved = saveSession(state);
    res.status(201).json({ business, ...buildPayload(saved) });
  });

  app.post('/api/contracts', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { businessId, serviceFrequency, estimatedPickupKg } = req.body ?? {};

    const biz = state.businesses.find((b) => b.id === businessId);
    if (!biz) return res.status(400).json({ error: 'Biznes subyekti topilmadi.' });
    if (!['HarKuni', 'Haftada3Marta', 'Haftada2Marta'].includes(serviceFrequency)) {
      return res.status(400).json({ error: 'Xizmat davriyligini tanlang.' });
    }
    const kg = Number(estimatedPickupKg);
    if (!Number.isFinite(kg) || kg < 20 || kg > 2000) {
      return res.status(400).json({ error: 'Bir martalik taxminiy vazn 20 dan 2 000 kg gacha bo‘lishi kerak.' });
    }

    const baseTariff = state.tariffs.find((t) =>
      biz.legalType === 'YATT' ? t.code === 'BZ-YATT' : t.code === 'BZ-MCHJ'
    )?.priceUzs ?? (biz.legalType === 'YATT' ? 850000 : 1650000);

    const freqMult =
      serviceFrequency === 'HarKuni' ? 1.3 : serviceFrequency === 'Haftada3Marta' ? 1 : 0.8;
    const monthlyTariffUzs = Math.round((baseTariff * freqMult) / 10000) * 10000;

    const now = new Date();
    const contract = {
      id: `cnt-${Date.now()}`,
      businessId: biz.id,
      serviceFrequency: serviceFrequency as ContractFrequency,
      estimatedPickupKg: Math.round(kg),
      monthlyTariffUzs,
      status: 'Ariza' as const,
      nextMandatoryDeadline: new Date(now.getTime() + 12 * 3600 * 1000).toISOString(),
      requiresPickup: false,
      createdAt: now.toISOString(),
      source: 'HAQIQIY' as const,
    };

    state.contracts.unshift(contract);
    pushNotification(state, {
      targetRole: 'admin',
      title: 'Yangi biznes shartnoma arizasi',
      message: `${biz.name} (${biz.legalType}) — ${kg} kg, oylik ${monthlyTariffUzs.toLocaleString('uz-UZ')} so‘m shartnoma so‘radi.`,
      relatedId: contract.id,
    });

    const saved = saveSession(state);
    res.status(201).json({ contract, ...buildPayload(saved) });
  });

  app.patch('/api/contracts/:id/status', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const contract = state.contracts.find((c) => c.id === req.params.id);
    if (!contract) return res.status(404).json({ error: 'Shartnoma topilmadi.' });

    const { status } = req.body ?? {};
    if (!['Ariza', 'Faol', 'Toxtatilgan', 'RadEtilgan'].includes(status)) {
      return res.status(400).json({ error: 'Noto‘g‘ri shartnoma holati.' });
    }

    contract.status = status as ContractStatus;
    const biz = state.businesses.find((b) => b.id === contract.businessId);
    if (status === 'Faol') {
      contract.activatedAt = new Date().toISOString();
      contract.requiresPickup = true;
      contract.nextMandatoryDeadline = new Date(Date.now() + 5 * 3600 * 1000).toISOString();
      pushNotification(state, {
        targetRole: 'dispetcher',
        title: 'Faol biznes majburiyati yaratildi',
        message: `${biz?.name ?? 'Biznes'} shartnomasi faollashtirildi (${contract.estimatedPickupKg} kg). AI rejalashtirish navbatiga qo‘shildi.`,
        relatedId: contract.id,
      });
    } else {
      contract.requiresPickup = false;
    }

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  // 7. Special Waste (Maxsus chiqindi) endpoints
  app.post('/api/special-orders', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { requesterType, requesterId, requesterName, address, mahallaId, wasteType, description, estimatedKg } =
      req.body ?? {};

    if (wasteType !== 'Qurilish' && wasteType !== 'YirikGabarit') {
      return res.status(400).json({ error: 'Chiqindi turini tanlang (Qurilish yoki Yirik gabaritli).' });
    }
    const kg = Number(estimatedKg);
    if (!Number.isFinite(kg) || kg < 100 || kg > 12000) {
      return res.status(400).json({ error: 'Maxsus chiqindi vazni 100 kg dan 12 000 kg gacha bo‘lishi kerak.' });
    }
    if (typeof description !== 'string' || description.trim().length < 5) {
      return res.status(400).json({ error: 'Chiqindi tavsifini kamida 5 ta belgi bilan kiriting.' });
    }

    const order = {
      id: `spc-${Date.now()}`,
      requesterType: requesterType === 'Biznes' ? ('Biznes' as const) : ('Aholi' as const),
      requesterId: String(requesterId || 'custom'),
      requesterName: String(requesterName || 'Buyurtmachi').slice(0, 100),
      address: String(address || 'Toshkent').slice(0, 180),
      mahallaId: state.mahallas.some((m) => m.id === mahallaId) ? mahallaId : state.mahallas[0].id,
      wasteType: wasteType as SpecialWasteType,
      description: description.trim().slice(0, 350),
      estimatedKg: Math.round(kg),
      status: 'Yangi' as const,
      createdAt: new Date().toISOString(),
      source: 'HAQIQIY' as const,
    };

    state.specialOrders.unshift(order);
    pushNotification(state, {
      targetRole: 'dispetcher',
      title: 'Yangi maxsus chiqindi buyurtmasi',
      message: `${order.requesterName} (${order.wasteType === 'Qurilish' ? 'Qurilish chiqindisi' : 'Yirik gabaritli'}) — ${order.estimatedKg} kg. Narx taklifi tayyorlang.`,
      relatedId: order.id,
    });

    const saved = saveSession(state);
    res.status(201).json({ order, ...buildPayload(saved) });
  });

  app.post('/api/special-orders/:id/quote', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const order = state.specialOrders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Maxsus buyurtma topilmadi.' });
    if (order.status !== 'Yangi' && order.status !== 'NarxTaklifQilindi') {
      return res.status(400).json({ error: 'Faqat yangi yoki narx taklifi bosqichidagi buyurtmaga narx belgilash mumkin.' });
    }

    const price = Number(req.body?.quotedPriceUzs);
    if (!Number.isFinite(price) || price < 50000) {
      return res.status(400).json({ error: 'Narx taklifi kamida 50 000 so‘m bo‘lishi kerak.' });
    }

    order.quotedPriceUzs = Math.round(price);
    order.quoteNote =
      typeof req.body?.quoteNote === 'string' && req.body.quoteNote.trim()
        ? req.body.quoteNote.trim().slice(0, 200)
        : 'Maxsus texnika, yuklash va poligonga olib borish narxi.';
    order.status = 'NarxTaklifQilindi';

    pushNotification(state, {
      targetRole: order.requesterType === 'Biznes' ? 'biznes' : 'aholi',
      householdId: order.requesterType === 'Aholi' ? order.requesterId : undefined,
      businessId: order.requesterType === 'Biznes' ? order.requesterId : undefined,
      title: 'Maxsus buyurtma narx taklifi tayyor',
      message: `${order.wasteType === 'Qurilish' ? 'Qurilish' : 'Yirik gabaritli'} chiqindi (${order.estimatedKg} kg) uchun narx: ${order.quotedPriceUzs.toLocaleString('uz-UZ')} so‘m.`,
      relatedId: order.id,
    });

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  app.post('/api/special-orders/:id/accept', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const order = state.specialOrders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Buyurtma topilmadi.' });
    if (order.status !== 'NarxTaklifQilindi') {
      return res.status(400).json({ error: 'Avval narx taklifi yuborilgan bo‘lishi kerak.' });
    }

    order.status = 'QabulQilindi';
    pushNotification(state, {
      targetRole: 'dispetcher',
      title: 'Mijoz narx taklifini qabul qildi',
      message: `${order.requesterName} ${order.quotedPriceUzs?.toLocaleString('uz-UZ')} so‘mlik maxsus buyurtmani tasdiqladi. Mos Maxsus texnika biriktiring.`,
      relatedId: order.id,
    });

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  app.post('/api/special-orders/:id/assign', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const order = state.specialOrders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Buyurtma topilmadi.' });
    if (order.status !== 'QabulQilindi') {
      return res.status(400).json({ error: 'Texnika biriktirish uchun avval mijoz narx taklifini qabul qilishi shart.' });
    }

    const vehicle = state.vehicles.find((v) => v.id === req.body?.vehicleId);
    if (!vehicle) return res.status(400).json({ error: 'Texnika topilmadi.' });
    if (vehicle.type !== 'Maxsus') {
      return res.status(400).json({
        error: 'Qurilish va yirik gabaritli chiqindilar uchun faqat "Maxsus" turdagi texnika tayinlanishi shart.',
      });
    }
    if (vehicle.status === 'Buzilgan' || vehicle.status === 'Tamirda') {
      return res.status(400).json({ error: 'Tanlangan maxsus texnika nosoz holatda.' });
    }
    const remainingCapacityKg = Math.max(0, vehicle.capacityKg - vehicle.currentLoadKg);
    if (vehicle.isFull || order.estimatedKg > remainingCapacityKg) {
      return res.status(400).json({
        error: `Maxsus texnikada bo‘sh yuk sig‘imi yetarli emas! Bo‘sh sig‘im: ${remainingCapacityKg} kg, buyurtma: ${order.estimatedKg} kg. Avval yukni tushiring yoki kattaroq maxsus texnika tanlang.`,
      });
    }

    // Validate driver eligibility (assigned or requested driver must hold C/CE license, be available, and not on conflicting active route)
    const driverIdToCheck =
      typeof req.body?.driverId === 'string' && req.body.driverId.trim()
        ? req.body.driverId.trim()
        : vehicle.driverId;
    const assignedDriver = driverIdToCheck
      ? state.drivers.find((d) => d.id === driverIdToCheck)
      : undefined;
    if (!assignedDriver) {
      return res.status(400).json({
        error: `${vehicle.plateNumber} maxsus texnikasiga malakali haydovchi biriktirilmagan. Avtopark bo‘limida haydovchi biriktiring.`,
      });
    }
    if (assignedDriver.availability === 'DamOlishda') {
      return res.status(400).json({
        error: `Haydovchi ${assignedDriver.fullName} dam olishda — maxsus topshiriqqa tayinlab bo‘lmaydi.`,
      });
    }
    if (!/\b(C|CE)\b/i.test(assignedDriver.licenseCategory)) {
      return res.status(400).json({
        error: `Haydovchi ${assignedDriver.fullName} toifasi (${assignedDriver.licenseCategory}) og‘ir maxsus texnika (C / CE) uchun yetarli emas.`,
      });
    }
    const conflictingRoute = state.routes.find(
      (r) =>
        r.status === 'Jarayonda' &&
        (r.vehicleId === vehicle.id || r.driverId === assignedDriver.id)
    );
    if (conflictingRoute) {
      return res.status(409).json({
        error: `Texnika yoki haydovchi hozir ${conflictingRoute.code} faol reysida band.`,
      });
    }

    order.assignedVehicleId = vehicle.id;
    order.assignedDriverId = assignedDriver.id;
    order.status = 'Tayinlandi';

    pushNotification(state, {
      targetRole: 'haydovchi',
      title: 'Maxsus chiqindi topshirig‘i',
      message: `${vehicle.plateNumber} (${assignedDriver.fullName}): ${order.requesterName} (${order.address}) — ${order.estimatedKg} kg ${order.wasteType === 'Qurilish' ? 'qurilish' : 'yirik gabaritli'} chiqindi.`,
      relatedId: order.id,
    });
    appendAuditLog(state, {
      actorRole: 'dispetcher',
      action: 'SPECIAL_ORDER_ASSIGNED',
      entityType: 'maxsus',
      entityId: order.id,
      previousStatus: 'QabulQilindi',
      newStatus: 'Tayinlandi',
      summaryUz: `Maxsus buyurtma (${order.estimatedKg} kg) ${vehicle.plateNumber} va haydovchi ${assignedDriver.fullName} (${assignedDriver.licenseCategory}) ga tayinlandi.`,
    });

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  app.post('/api/special-orders/:id/complete', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const order = state.specialOrders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Buyurtma topilmadi.' });
    if (order.status !== 'Tayinlandi') {
      return res.status(400).json({ error: 'Faqat maxsus texnika tayinlangan buyurtmani yakunlash mumkin.' });
    }

    const actualKg =
      req.body?.actualKg !== undefined && Number(req.body.actualKg) > 0
        ? Math.round(Number(req.body.actualKg))
        : order.estimatedKg;

    order.actualKg = actualKg;
    order.status = 'Yakunlandi';
    order.completedAt = new Date().toISOString();

    const veh = state.vehicles.find((v) => v.id === order.assignedVehicleId);
    if (veh) {
      veh.totalUnloadedKg += actualKg;
    }

    pushNotification(state, {
      targetRole: order.requesterType === 'Biznes' ? 'biznes' : 'aholi',
      householdId: order.requesterType === 'Aholi' ? order.requesterId : undefined,
      businessId: order.requesterType === 'Biznes' ? order.requesterId : undefined,
      title: 'Maxsus chiqindi olib ketildi',
      message: `${order.wasteType === 'Qurilish' ? 'Qurilish' : 'Yirik gabaritli'} buyurtmangiz (${actualKg} kg) bajarildi. Iltimos, qabul qilinganini tasdiqlang.`,
      relatedId: order.id,
    });

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  app.post('/api/special-orders/:id/confirm', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const order = state.specialOrders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Maxsus buyurtma topilmadi.' });
    if (order.status !== 'Yakunlandi' && order.status !== 'Tasdiqlangan') {
      return res.status(400).json({ error: 'Faqat bajarilgan maxsus buyurtmani tasdiqlash mumkin.' });
    }

    order.status = 'Tasdiqlangan';
    order.confirmedByCustomerAt = new Date().toISOString();

    pushNotification(state, {
      targetRole: 'admin',
      title: 'Maxsus buyurtma mijoz tomonidan tasdiqlandi',
      message: `${order.requesterName} (${order.actualKg ?? order.estimatedKg} kg) maxsus chiqindi xizmatini tasdiqladi.`,
      relatedId: order.id,
    });

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  // Configurable Emissions & Cost Parameters
  app.patch('/api/config/emissions', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const {
      dieselKgCo2PerLiter,
      dieselPriceUzsPerLiter,
      driverCostPerHourUzs,
      maintenanceCostPerKmUzs,
      baselineKgPerResidentPerDay,
    } = req.body ?? {};

    if (dieselKgCo2PerLiter !== undefined) {
      const v = Number(dieselKgCo2PerLiter);
      if (!Number.isFinite(v) || v < 1.5 || v > 4.0) {
        return res.status(400).json({ error: 'CO2 omili 1.5 dan 4.0 kg/L gacha bo‘lishi kerak.' });
      }
      state.emissionsConfig.dieselKgCo2PerLiter = Number(v.toFixed(2));
    }
    if (dieselPriceUzsPerLiter !== undefined) {
      const v = Number(dieselPriceUzsPerLiter);
      if (!Number.isFinite(v) || v < 5000 || v > 30000) {
        return res.status(400).json({ error: 'Dizel narxi 5 000 dan 30 000 so‘m/L gacha bo‘lishi kerak.' });
      }
      state.emissionsConfig.dieselPriceUzsPerLiter = Math.round(v);
    }
    if (driverCostPerHourUzs !== undefined) {
      const v = Number(driverCostPerHourUzs);
      if (!Number.isFinite(v) || v < 15000 || v > 150000) {
        return res.status(400).json({ error: 'Haydovchi soatlik xarajati noto‘g‘ri.' });
      }
      state.emissionsConfig.driverCostPerHourUzs = Math.round(v);
    }
    if (maintenanceCostPerKmUzs !== undefined) {
      const v = Number(maintenanceCostPerKmUzs);
      if (!Number.isFinite(v) || v < 500 || v > 10000) {
        return res.status(400).json({ error: 'Texnik xizmat xarajati noto‘g‘ri.' });
      }
      state.emissionsConfig.maintenanceCostPerKmUzs = Math.round(v);
    }
    if (baselineKgPerResidentPerDay !== undefined) {
      const v = Number(baselineKgPerResidentPerDay);
      if (!Number.isFinite(v) || v < 0.3 || v > 2.5) {
        return res.status(400).json({ error: 'Kunlik me’yor 0.3 dan 2.5 kg/kishi gacha bo‘lishi kerak.' });
      }
      state.emissionsConfig.baselineKgPerResidentPerDay = Number(v.toFixed(2));
    }

    const saved = saveSession(state);
    res.json(buildPayload(saved));
  });

  // Government & Regional Monitoring (Authorized Regional Admin Gate)
  app.get('/api/regional/overview', (req, res) => {
    const authHeader = req.headers['x-olibket-regional-auth'];
    if (authHeader !== 'authorized-regional-admin') {
      return res.status(403).json({
        error: 'Hududiy monitoring bo‘limi faqat vakolatli hududiy administratorlar uchun ruxsat etilgan.',
      });
    }
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    res.json({
      overview: computeRegionalOverview(state),
    });
  });

  // 8. Administrator CRUD endpoints
  app.post('/api/admin/mahallas', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { name, district, scheduleDays } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ error: 'Mahalla nomini kiriting.' });
    }
    const offset = state.mahallas.length * 0.015;
    state.mahallas.push({
      id: `mah-${Date.now()}`,
      name: name.trim().slice(0, 80),
      district: typeof district === 'string' && district.trim() ? district.trim().slice(0, 60) : 'Toshkent tumani',
      city: 'Toshkent',
      scheduleDays: typeof scheduleDays === 'string' && scheduleDays.trim() ? scheduleDays.trim().slice(0, 80) : 'Dushanba, Payshanba',
      sanitationCompanyId: state.sanitationCompanies[0]?.id ?? 'cmp-chilonzor-maxsus',
      centerLat: Number((41.31 + offset).toFixed(4)),
      centerLng: Number((69.25 + offset).toFixed(4)),
      coordinateSource: 'SINTETIK_DEMO',
      source: 'HAQIQIY',
    });
    res.status(201).json(buildPayload(saveSession(state)));
  });

  app.post('/api/admin/streets', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { mahallaId, name, distanceFromDepotKm } = req.body ?? {};
    const mah = state.mahallas.find((m) => m.id === mahallaId);
    if (!mah) {
      return res.status(400).json({ error: 'Mahallani tanlang.' });
    }
    if (typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ error: 'Ko‘cha nomini kiriting.' });
    }
    const shift = (state.streets.length % 5) * 0.003;
    state.streets.push({
      id: `str-${Date.now()}`,
      mahallaId,
      name: name.trim().slice(0, 80),
      distanceFromDepotKm: Number(distanceFromDepotKm) > 0 ? Number(distanceFromDepotKm) : 8.5,
      collectionFrequencyPerWeek: 3,
      coordinates: [
        [Number((mah.centerLat - 0.003 + shift).toFixed(5)), Number((mah.centerLng - 0.006).toFixed(5))],
        [Number((mah.centerLat + 0.002 + shift).toFixed(5)), Number((mah.centerLng + 0.006).toFixed(5))],
      ],
      coordinateSource: 'SINTETIK_DEMO',
      source: 'HAQIQIY',
    });
    res.status(201).json(buildPayload(saveSession(state)));
  });

  app.post('/api/admin/households', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { streetId, houseNumber, ownerName, phone, avgWasteKg, residentCount } = req.body ?? {};
    const street = state.streets.find((s) => s.id === streetId);
    if (!street) return res.status(400).json({ error: 'Ko‘chani tanlang.' });
    if (typeof ownerName !== 'string' || ownerName.trim().length < 2) {
      return res.status(400).json({ error: 'Xonadon egasi F.I.Sh. ni kiriting.' });
    }
    const num = Number(houseNumber) || state.households.filter((h) => h.streetId === street.id).length + 1;
    const baseCoord = street.coordinates[0] ?? [41.3111, 69.2797];
    const hhId = `hh-${Date.now()}`;
    const hhCode = `HH-${String(num).padStart(3, '0')}`;
    state.households.unshift({
      id: hhId,
      code: hhCode,
      qrToken: generateHouseholdQrToken(hhCode, hhId),
      mahallaId: street.mahallaId,
      streetId: street.id,
      houseNumber: num,
      ownerName: ownerName.trim().slice(0, 80),
      phone: typeof phone === 'string' && phone.trim() ? phone.trim().slice(0, 25) : '+998 90 100 00 00',
      residentCount: Number(residentCount) >= 1 && Number(residentCount) <= 20 ? Math.round(Number(residentCount)) : 4,
      avgWasteKg: Number(avgWasteKg) >= 10 ? Math.round(Number(avgWasteKg)) : 45,
      serviceCategory: 'shahar_xonadon',
      localScheduleIntervalDays: null,
      nextScheduledDate: new Date().toISOString().slice(0, 10),
      mandatoryDeadline: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      lastCollectedAt: null,
      lastConfirmedAt: null,
      lastQrScannedAt: null,
      lastQrScannedByDriverId: null,
      requiresPickup: true,
      lat: baseCoord[0],
      lng: baseCoord[1],
      coordinateSource: 'SINTETIK_DEMO',
      source: 'HAQIQIY',
    });
    res.status(201).json(buildPayload(saveSession(state)));
  });

  app.post('/api/admin/vehicles', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { plateNumber, model, type, capacityKg, fuelConsumptionPer100Km, assignedMahallaIds } = req.body ?? {};
    if (typeof plateNumber !== 'string' || plateNumber.trim().length < 4) {
      return res.status(400).json({ error: 'Davlat raqamini kiriting.' });
    }
    const cap = Number(capacityKg);
    if (!Number.isFinite(cap) || cap < 500) {
      return res.status(400).json({ error: 'Yuk sig‘imi kamida 500 kg bo‘lishi kerak.' });
    }
    const validMahallaIds = Array.isArray(assignedMahallaIds)
      ? assignedMahallaIds.filter((id) => state.mahallas.some((m) => m.id === id))
      : [];
    const todayIso = new Date().toISOString().slice(0, 10);
    const nextInspIso = new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    state.vehicles.push({
      id: `veh-${Date.now()}`,
      plateNumber: plateNumber.trim().toUpperCase().slice(0, 20),
      model: typeof model === 'string' && model.trim() ? model.trim().slice(0, 80) : 'Isuzu NPR',
      type: type === 'Maxsus' ? 'Maxsus' : 'Maishiy',
      capacityKg: Math.round(cap),
      currentLoadKg: 0,
      fuelConsumptionPer100Km: Number(fuelConsumptionPer100Km) > 0 ? Number(fuelConsumptionPer100Km) : 19.0,
      status: 'Faol',
      assignedMahallaIds: validMahallaIds.length > 0 ? validMahallaIds : state.mahallas.map((m) => m.id),
      sanitationCompanyId: state.sanitationCompanies[0]?.id ?? 'cmp-chilonzor-maxsus',
      driverId: null,
      isFull: false,
      totalUnloadedKg: 0,
      mileageKm: 0,
      workingHours: 0,
      lastInspectionDate: todayIso,
      nextInspectionDueDate: nextInspIso,
      nextServiceMileageKm: 10000,
      maintenanceIntervalKm: 10000,
      maintenanceIntervalHours: 250,
      lastServiceWorkingHours: 0,
      source: 'HAQIQIY',
    });
    res.status(201).json(buildPayload(saveSession(state)));
  });

  app.post('/api/admin/drivers', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { fullName, phone, licenseCategory, assignedVehicleId } = req.body ?? {};
    if (typeof fullName !== 'string' || fullName.trim().length < 3) {
      return res.status(400).json({ error: 'Haydovchi F.I.Sh. ni kiriting.' });
    }
    const targetVeh = assignedVehicleId
      ? state.vehicles.find((v) => v.id === String(assignedVehicleId))
      : null;
    if (assignedVehicleId && !targetVeh) {
      return res.status(400).json({ error: 'Tanlangan texnika topilmadi.' });
    }
    const newDriver = {
      id: `drv-${Date.now()}`,
      fullName: fullName.trim().slice(0, 80),
      phone: typeof phone === 'string' && phone.trim() ? phone.trim().slice(0, 25) : '+998 90 123 45 67',
      licenseCategory: typeof licenseCategory === 'string' && licenseCategory.trim() ? licenseCategory.trim().slice(0, 20) : 'C',
      availability: 'Bosh' as const,
      assignedVehicleId: targetVeh ? targetVeh.id : null,
      source: 'HAQIQIY' as const,
    };
    state.drivers.push(newDriver);
    if (targetVeh) {
      for (const d of state.drivers) {
        if (d.id !== newDriver.id && d.assignedVehicleId === targetVeh.id) {
          d.assignedVehicleId = null;
        }
      }
      targetVeh.driverId = newDriver.id;
    }
    res.status(201).json(buildPayload(saveSession(state)));
  });

  app.patch('/api/admin/tariffs/:id', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const tariff = state.tariffs.find((t) => t.id === req.params.id);
    if (!tariff) return res.status(404).json({ error: 'Tarif topilmadi.' });
    const price = Number(req.body?.priceUzs);
    if (!Number.isFinite(price) || price < 1000) {
      return res.status(400).json({ error: 'Tarif narxi kamida 1 000 so‘m bo‘lishi kerak.' });
    }
    tariff.priceUzs = Math.round(price);
    if (typeof req.body?.active === 'boolean') tariff.active = req.body.active;
    res.json(buildPayload(saveSession(state)));
  });

  app.patch('/api/admin/complaints/:id', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const cmp = state.complaints.find((c) => c.id === req.params.id);
    if (!cmp) return res.status(404).json({ error: 'Shikoyat topilmadi.' });
    if (['Ochiq', 'KoribChiqilmoqda', 'HalQilindi'].includes(req.body?.status)) {
      cmp.status = req.body.status;
    }
    if (typeof req.body?.resolutionNote === 'string') {
      cmp.resolutionNote = req.body.resolutionNote.trim().slice(0, 300);
    }
    res.json(buildPayload(saveSession(state)));
  });

  // ============================================================================
  // OLIBKET 3.0 ENTERPRISE & REAL-WORLD DEPLOYMENT ENDPOINTS
  // ============================================================================

  // 9. Legal Compliance Engine (VMQ 95 / 648)
  app.patch('/api/compliance/config', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { maxDaysByCategory, alertBeforeHours } = req.body ?? {};
    const validCats: ServicePointCategory[] = [
      'shahar_xonadon',
      'boshqa_xonadon',
      'shahar_punkt',
      'boshqa_punkt',
    ];
    if (maxDaysByCategory && typeof maxDaysByCategory === 'object') {
      for (const cat of validCats) {
        if (maxDaysByCategory[cat] !== undefined) {
          const val = Number(maxDaysByCategory[cat]);
          if (!Number.isFinite(val) || val < 1 || val > 14) {
            return res.status(400).json({ error: `${cat} uchun muddat 1 dan 14 kungacha bo‘lishi kerak.` });
          }
          state.legalComplianceConfig.maxDaysByCategory[cat] = Math.round(val);
        }
      }
    }
    if (alertBeforeHours !== undefined) {
      const h = Number(alertBeforeHours);
      if (!Number.isFinite(h) || h < 1 || h > 72) {
        return res.status(400).json({ error: 'Ogohlantirish vaqti 1 dan 72 soatgacha bo‘lishi kerak.' });
      }
      state.legalComplianceConfig.alertBeforeHours = Math.round(h);
    }
    res.json(buildPayload(saveSession(state)));
  });

  app.patch('/api/compliance/households/:id', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const hh = state.households.find((h) => h.id === req.params.id);
    if (!hh) return res.status(404).json({ error: 'Xonadon topilmadi.' });

    const { serviceCategory, localScheduleIntervalDays } = req.body ?? {};
    const validCats: ServicePointCategory[] = [
      'shahar_xonadon',
      'boshqa_xonadon',
      'shahar_punkt',
      'boshqa_punkt',
    ];
    if (serviceCategory && validCats.includes(serviceCategory)) {
      hh.serviceCategory = serviceCategory;
    }
    if (localScheduleIntervalDays !== undefined) {
      if (localScheduleIntervalDays === null || localScheduleIntervalDays === '') {
        hh.localScheduleIntervalDays = null;
      } else {
        const d = Number(localScheduleIntervalDays);
        if (!Number.isFinite(d) || d < 1 || d > 7) {
          return res.status(400).json({ error: 'Mahalliy jadval davriyligi 1 dan 7 kungacha bo‘lishi kerak.' });
        }
        hh.localScheduleIntervalDays = Math.round(d);
      }
    }
    res.json(buildPayload(saveSession(state)));
  });

  // 10. Real Permission-Based Driver GPS & Arrival Notifications
  app.post('/api/driver/gps', async (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { driverId, vehicleId, routeId, lat, lng, accuracyMeters, speedKmh, shiftActive } =
      req.body ?? {};

    const driver = state.drivers.find((d) => d.id === driverId);
    if (!driver) return res.status(404).json({ error: 'Haydovchi topilmadi.' });

    const latNum = Number(lat);
    const lngNum = Number(lng);
    const accNum = Number(accuracyMeters);
    if (
      !Number.isFinite(latNum) ||
      !Number.isFinite(lngNum) ||
      latNum < -90 ||
      latNum > 90 ||
      lngNum < -180 ||
      lngNum > 180
    ) {
      return res.status(400).json({ error: 'GPS koordinatalari noto‘g‘ri.' });
    }
    if (!Number.isFinite(accNum) || accNum < 0 || accNum > 50000) {
      return res.status(400).json({ error: 'GPS aniqlik qiymati (metr) noto‘g‘ri.' });
    }

    const activeRoute = routeId
      ? state.routes.find((r) => r.id === routeId)
      : state.routes.find((r) => r.driverId === driver.id && r.status === 'Jarayonda');

    // Compute ETA via real road-routing provider ONLY when ROUTING_PROVIDER_URL is configured and HTTPS
    let etaMinutes: number | null = null;
    let etaSource: 'YO_L_MARSHRUTI' | 'TOGRI_CHIZIQ_TAXMIN' | 'MAVJUD_EMAS' = 'MAVJUD_EMAS';

    const nextStop = activeRoute?.stops.find((s) => s.status === 'Kutilmoqda');
    const nextHh = nextStop
      ? state.households.find((h) => h.id === nextStop.targetId)
      : undefined;

    if (nextHh && accNum <= 500) {
      const routingUrl = process.env.ROUTING_PROVIDER_URL?.trim() ?? '';
      let usedRoadProvider = false;
      if (routingUrl.startsWith('https://')) {
        try {
          const parsedUrl = new URL(routingUrl);
          const host = parsedUrl.hostname.toLowerCase();
          const isPrivate =
            host === 'localhost' ||
            host === '127.0.0.1' ||
            host.startsWith('10.') ||
            host.startsWith('192.168.') ||
            host.startsWith('169.254.');
          if (!isPrivate) {
            const cleanBase = routingUrl.replace(/\/+$/, '');
            const url = `${cleanBase}/route/v1/driving/${lngNum},${latNum};${nextHh.lng},${nextHh.lat}?overview=false`;
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 4000);
            try {
              const r = await fetch(url, { signal: controller.signal });
              if (r.ok) {
                const json = (await r.json()) as { routes?: Array<{ duration?: number }> };
                const durSec = json.routes?.[0]?.duration;
                if (typeof durSec === 'number' && Number.isFinite(durSec)) {
                  etaMinutes = Math.max(1, Math.round(durSec / 60));
                  etaSource = 'YO_L_MARSHRUTI';
                  usedRoadProvider = true;
                }
              }
            } finally {
              clearTimeout(timer);
            }
          }
        } catch {
          // Fall back cleanly without throwing
        }
      }

      if (!usedRoadProvider) {
        const distM = haversineMeters(latNum, lngNum, nextHh.lat, nextHh.lng);
        if (distM <= 25000) {
          etaMinutes = Math.max(1, Math.round((distM / 1000 / 25) * 60));
          etaSource = 'TOGRI_CHIZIQ_TAXMIN';
        }
      }
    }

    const nowIso = new Date().toISOString();
    state.driverTelemetry[driver.id] = {
      driverId: driver.id,
      vehicleId: vehicleId || driver.assignedVehicleId || null,
      routeId: activeRoute?.id ?? null,
      lat: Number(latNum.toFixed(6)),
      lng: Number(lngNum.toFixed(6)),
      accuracyMeters: Math.round(accNum),
      speedKmh:
        speedKmh !== undefined && Number.isFinite(Number(speedKmh))
          ? Number(Number(speedKmh).toFixed(1))
          : null,
      timestamp: nowIso,
      shiftActive: shiftActive !== false,
      etaMinutes,
      etaSource,
      source: 'HAQIQIY_GPS',
    };

    // Trigger resident arrival notification when vehicle with reliable GPS approaches within 800m
    let arrivalNotificationsSent = 0;
    if (activeRoute && accNum <= 300) {
      const pendingStops = activeRoute.stops.filter((s) => s.status === 'Kutilmoqda' && s.kind === 'xonadon');
      for (const st of pendingStops.slice(0, 8)) {
        const hh = state.households.find((h) => h.id === st.targetId);
        if (!hh) continue;
        const distM = haversineMeters(latNum, lngNum, hh.lat, hh.lng);
        if (distM <= 800) {
          const alreadyNotifiedRecently = state.notifications.some(
            (n) =>
              n.householdId === hh.id &&
              n.title === 'Chiqindi mashinasi yaqinlashmoqda' &&
              Date.now() - Date.parse(n.createdAt) < 30 * 60 * 1000
          );
          if (!alreadyNotifiedRecently) {
            pushNotification(state, {
              targetRole: 'aholi',
              householdId: hh.id,
              title: 'Chiqindi mashinasi yaqinlashmoqda',
              message: `${activeRoute.code} reysi mashinasi xonadoningizga yaqinlashdi (~${distM} m${etaMinutes ? `, taxminiy yetib kelish: ${etaMinutes} daqiqa` : ''}). Iltimos, chiqindini tayyorlab qo‘ying.`,
              relatedId: activeRoute.id,
            });
            arrivalNotificationsSent += 1;
          }
        }
      }
    }

    const saved = saveSession(state);
    res.json({
      telemetry: saved.driverTelemetry[driver.id],
      arrivalNotificationsSent,
      routingProviderConfigured: Boolean(process.env.ROUTING_PROVIDER_URL?.trim().startsWith('https://')),
      ...buildPayload(saved),
    });
  });

  app.post('/api/driver/gps/stop', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const driverId = String(req.body?.driverId ?? '');
    if (driverId && state.driverTelemetry[driverId]) {
      state.driverTelemetry[driverId].shiftActive = false;
    }
    res.json(buildPayload(saveSession(state)));
  });

  // 11. AI Waste Image Classification (Gemini Multimodal)
  app.post('/api/ai/classify-waste', async (req, res) => {
    const { imageBase64, mimeType } = req.body ?? {};
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    if (typeof mimeType !== 'string' || !allowedMimes.includes(mimeType)) {
      return res.status(400).json({ error: 'Faqat JPEG, PNG yoki WebP formatdagi fotosuratlar qabul qilinadi.' });
    }
    if (typeof imageBase64 !== 'string' || imageBase64.length < 100 || imageBase64.length > 5_500_000) {
      return res.status(400).json({ error: 'Fotosurat hajmi noto‘g‘ri (maksimal 4 MB).' });
    }
    const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    const classified = await classifyWasteImageWithGemini(cleanBase64, mimeType);
    if (!classified.ok) {
      return res.status(502).json({ error: classified.errorMessage });
    }
    res.json({ classification: classified.result });
  });

  // 12. Uzbek Voice Assistant (Audio Transcription + Structured Reviewable Draft)
  app.post('/api/ai/voice-parse', async (req, res) => {
    const { transcriptText, audioBase64, audioMimeType } = req.body ?? {};
    if (audioBase64 !== undefined) {
      const allowedAudio = ['audio/webm', 'audio/mp3', 'audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4'];
      if (typeof audioMimeType !== 'string' || !allowedAudio.includes(audioMimeType)) {
        return res.status(400).json({ error: 'Audio formati qo‘llab-quvvatlanmaydi (webm, mp3, wav, ogg).' });
      }
      if (typeof audioBase64 !== 'string' || audioBase64.length > 5_500_000) {
        return res.status(400).json({ error: 'Audio fayl hajmi juda katta (maksimal 4 MB).' });
      }
    }
    const cleanAudio =
      typeof audioBase64 === 'string'
        ? audioBase64.replace(/^data:audio\/[a-zA-Z0-9.+-]+;base64,/, '')
        : undefined;
    const result = await parseUzbekVoiceRequestWithGemini({
      transcriptText: typeof transcriptText === 'string' ? transcriptText : undefined,
      audioBase64: cleanAudio,
      audioMimeType: typeof audioMimeType === 'string' ? audioMimeType : undefined,
    });
    if (!result.ok) {
      return res.status(400).json({ error: result.errorMessage });
    }
    res.json({ draft: result.draft });
  });

  // 13. Household QR Scan Verification (supplements, never replaces resident confirmation)
  app.post('/api/driver/routes/:id/stops/:stopId/qr-scan', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const route = state.routes.find((r) => r.id === req.params.id);
    if (!route) return res.status(404).json({ error: 'Reys topilmadi.' });
    if (route.status !== 'Jarayonda') {
      return res.status(400).json({ error: 'QR skanerlash uchun avval reysni boshlang.' });
    }
    const stop = route.stops.find((s) => s.id === req.params.stopId);
    if (!stop) return res.status(404).json({ error: 'Nuqta topilmadi.' });
    if (stop.kind !== 'xonadon') {
      return res.status(400).json({ error: 'Xonadon QR identifikatsiyasi faqat xonadon nuqtalari uchun ishlaydi.' });
    }

    const hh = state.households.find((h) => h.id === stop.targetId);
    if (!hh) return res.status(404).json({ error: 'Xonadon topilmadi.' });

    const scannedToken = String(req.body?.qrToken ?? '').trim().toUpperCase();
    if (!scannedToken) {
      return res.status(400).json({ error: 'QR kod qiymatini kiriting yoki skanerlang.' });
    }
    if (scannedToken !== hh.qrToken.toUpperCase()) {
      return res.status(400).json({
        error: `QR kod mos kelmadi! Kutilgan xonadon kodi: ${hh.code}. Boshqa xonadon kodini skanerladingiz.`,
      });
    }

    const nowIso = new Date().toISOString();
    stop.qrScannedAt = nowIso;
    stop.qrToken = hh.qrToken;
    stop.qrVerifiedByDriverId = route.driverId ?? 'drv-unknown';
    hh.lastQrScannedAt = nowIso;
    hh.lastQrScannedByDriverId = route.driverId ?? 'drv-unknown';

    pushNotification(state, {
      targetRole: 'aholi',
      householdId: hh.id,
      title: 'Xonadon QR kodi tasdiqlandi',
      message: `${route.code} reysi haydovchisi xonadoningiz QR identifikatorini (${hh.qrToken}) skanerladi. Chiqindi olinganidan so‘ng xizmatni tasdiqlashingiz mumkin.`,
      relatedId: route.id,
    });

    res.json(buildPayload(saveSession(state)));
  });

  // 14. Offline Driver Mode Synchronization (Idempotency Keys + Conflict Handling)
  app.post('/api/driver/offline-sync', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const actions = req.body?.actions;
    if (!Array.isArray(actions) || actions.length === 0 || actions.length > 50) {
      return res.status(400).json({ error: 'Sinxronlash uchun 1 dan 50 tagacha oflayn amal yuborilishi kerak.' });
    }

    const results: Array<{
      idempotencyKey: string;
      status: 'applied' | 'duplicate' | 'conflict';
      messageUz: string;
    }> = [];

    for (const item of actions) {
      const key = typeof item?.idempotencyKey === 'string' ? item.idempotencyKey.trim() : '';
      const action = typeof item?.action === 'string' ? item.action : '';
      if (!key || key.length < 8 || key.length > 100) {
        results.push({
          idempotencyKey: key || 'invalid',
          status: 'conflict',
          messageUz: 'Idempotency kaliti yaroqsiz.',
        });
        continue;
      }

      if (state.processedIdempotencyKeys[key]) {
        results.push({
          idempotencyKey: key,
          status: 'duplicate',
          messageUz: 'Ushbu oflayn amal avval serverda qayd etilgan (takroriy yozuv oldi olindi).',
        });
        continue;
      }

      const nowIso = new Date().toISOString();

      if (action === 'collect') {
        const route = state.routes.find((r) => r.id === item.routeId);
        const stop = route?.stops.find((s) => s.id === item.stopId);
        const vehicle = route ? state.vehicles.find((v) => v.id === route.vehicleId) : undefined;
        if (!route || !stop || !vehicle) {
          results.push({ idempotencyKey: key, status: 'conflict', messageUz: 'Reys yoki nuqta topilmadi.' });
          continue;
        }
        if (route.status !== 'Jarayonda') {
          results.push({ idempotencyKey: key, status: 'conflict', messageUz: `Reys holati "${route.status}" — ijroda emas.` });
          continue;
        }
        if (stop.status !== 'Kutilmoqda') {
          results.push({ idempotencyKey: key, status: 'conflict', messageUz: `Nuqta allaqachon "${stop.status}" holatida.` });
          continue;
        }
        const kg = Math.round(Number(item.payload?.actualKg ?? stop.estimatedKg));
        if (!Number.isFinite(kg) || kg <= 0) {
          results.push({ idempotencyKey: key, status: 'conflict', messageUz: 'Vazn qiymati noto‘g‘ri.' });
          continue;
        }
        const loadCheck = canLoadStopOnVehicle(vehicle, kg);
        if (!loadCheck.allowed) {
          results.push({
            idempotencyKey: key,
            status: 'conflict',
            messageUz: `Sig‘im chegarasi: bo‘sh ${loadCheck.remainingCapacityKg} kg, so‘ralgan ${kg} kg.`,
          });
          continue;
        }
        stop.status = 'Olindi';
        stop.actualKg = kg;
        stop.completedAt = item.createdAt || nowIso;
        stop.syncedFromOfflineQueue = true;
        vehicle.currentLoadKg += kg;
        if (vehicle.currentLoadKg >= vehicle.capacityKg * 0.98) vehicle.isFull = true;
        route.totalActualKg = route.stops
          .filter((s) => s.status === 'Olindi')
          .reduce((s, st) => s + (st.actualKg ?? st.estimatedKg), 0);
        if (stop.kind === 'xonadon') {
          const hh = state.households.find((h) => h.id === stop.targetId);
          if (hh) {
            hh.lastCollectedAt = stop.completedAt ?? nowIso;
            hh.requiresPickup = false;
            hh.mandatoryDeadline = computeNextDeadlineAfterActualCollection(
              hh,
              Date.now(),
              state.legalComplianceConfig
            );
          }
          if (stop.requestId) {
            const rq = state.requests.find((r) => r.id === stop.requestId);
            if (rq) {
              rq.status = 'YigibOlingan';
              rq.actualCollectedKg = kg;
              rq.collectedAt = stop.completedAt;
            }
          } else {
            const createdReq = {
              id: `req-off-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              householdId: stop.targetId,
              mahallaId: stop.mahallaId,
              streetId: stop.streetId,
              estimatedKg: stop.estimatedKg,
              quantityLabel: `${kg} kg (oflayn sinxron)`,
              notes: `${route.code} reysi oflayn navbatdan sinxronlandi`,
              status: 'YigibOlingan' as const,
              mandatoryDeadline: stop.mandatoryDeadline,
              createdAt: nowIso,
              assignedRouteId: route.id,
              collectedAt: stop.completedAt,
              actualCollectedKg: kg,
              source: 'HAQIQIY' as const,
            };
            state.requests.unshift(createdReq);
            stop.requestId = createdReq.id;
          }
        }
        state.processedIdempotencyKeys[key] = { processedAt: nowIso, action };
        results.push({ idempotencyKey: key, status: 'applied', messageUz: `${stop.label} (${kg} kg) serverda saqlandi.` });
      } else if (action === 'no-waste') {
        const route = state.routes.find((r) => r.id === item.routeId);
        const stop = route?.stops.find((s) => s.id === item.stopId);
        if (!route || !stop || route.status !== 'Jarayonda' || stop.status !== 'Kutilmoqda') {
          results.push({ idempotencyKey: key, status: 'conflict', messageUz: 'Nuqta qayta ishlash uchun yaroqsiz.' });
          continue;
        }
        stop.status = 'ChiqindiYoq';
        stop.actualKg = 0;
        stop.completedAt = item.createdAt || nowIso;
        stop.syncedFromOfflineQueue = true;
        stop.notes = String(item.payload?.reason || 'Oflayn rejimda: chiqindi yo‘q').slice(0, 180);
        // Never reset legal deadline on uncollected stop
        if (stop.kind === 'xonadon') {
          const hh = state.households.find((h) => h.id === stop.targetId);
          if (hh) hh.requiresPickup = false;
        }
        state.processedIdempotencyKeys[key] = { processedAt: nowIso, action };
        results.push({ idempotencyKey: key, status: 'applied', messageUz: `${stop.label} — chiqindi yo‘q sifatida sinxronlandi.` });
      } else if (action === 'qr-scan') {
        const route = state.routes.find((r) => r.id === item.routeId);
        const stop = route?.stops.find((s) => s.id === item.stopId);
        const hh = stop ? state.households.find((h) => h.id === stop.targetId) : undefined;
        const token = String(item.payload?.qrToken ?? '').trim().toUpperCase();
        if (!route || !stop || !hh || token !== hh.qrToken.toUpperCase()) {
          results.push({ idempotencyKey: key, status: 'conflict', messageUz: 'QR kod yoki nuqta mos kelmadi.' });
          continue;
        }
        stop.qrScannedAt = item.createdAt || nowIso;
        stop.qrToken = hh.qrToken;
        stop.qrVerifiedByDriverId = route.driverId ?? 'drv-unknown';
        stop.syncedFromOfflineQueue = true;
        hh.lastQrScannedAt = stop.qrScannedAt;
        state.processedIdempotencyKeys[key] = { processedAt: nowIso, action };
        results.push({ idempotencyKey: key, status: 'applied', messageUz: `${hh.code} QR skaneri sinxronlandi.` });
      } else {
        results.push({ idempotencyKey: key, status: 'conflict', messageUz: `Noma’lum oflayn amal: ${action}` });
      }
    }

    const saved = saveSession(state);
    res.json({ results, ...buildPayload(saved) });
  });

  // 15. Fleet Maintenance endpoints
  app.post('/api/maintenance/records', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const {
      vehicleId,
      type,
      description,
      costUzs,
      mileageAtServiceKm,
      workingHoursAtService,
      performedBy,
      setUnderMaintenance,
      completed,
    } = req.body ?? {};

    const vehicle = state.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return res.status(404).json({ error: 'Texnika topilmadi.' });

    const validTypes: MaintenanceRecordType[] = [
      'RejaliTO',
      'Tamirlash',
      'TexnikKorik',
      'ShinaGidravlika',
    ];
    if (!validTypes.includes(type)) {
      return res.status(400).json({ error: 'Texnik xizmat turini tanlang.' });
    }
    if (typeof description !== 'string' || description.trim().length < 4) {
      return res.status(400).json({ error: 'Bajarilgan ish tavsifini kiriting.' });
    }
    const cost = Number(costUzs);
    if (!Number.isFinite(cost) || cost < 0 || cost > 500_000_000) {
      return res.status(400).json({ error: 'Ta’mir xarajati noto‘g‘ri.' });
    }
    const km =
      mileageAtServiceKm !== undefined && Number(mileageAtServiceKm) >= 0
        ? Math.round(Number(mileageAtServiceKm))
        : vehicle.mileageKm;
    const hrs =
      workingHoursAtService !== undefined && Number(workingHoursAtService) >= 0
        ? Math.round(Number(workingHoursAtService))
        : vehicle.workingHours;

    const record = {
      id: `mnt-${Date.now()}`,
      vehicleId: vehicle.id,
      date: new Date().toISOString().slice(0, 10),
      type: type as MaintenanceRecordType,
      description: description.trim().slice(0, 300),
      costUzs: Math.round(cost),
      mileageAtServiceKm: km,
      workingHoursAtService: hrs,
      performedBy:
        typeof performedBy === 'string' && performedBy.trim()
          ? performedBy.trim().slice(0, 80)
          : 'Ichki texnik ustaxona',
      completed: completed !== false,
      source: 'HAQIQIY' as const,
    };

    state.maintenanceRecords.unshift(record);
    if (km > vehicle.mileageKm) vehicle.mileageKm = km;
    if (hrs > vehicle.workingHours) vehicle.workingHours = hrs;

    if (type === 'RejaliTO' && record.completed) {
      vehicle.nextServiceMileageKm = vehicle.mileageKm + vehicle.maintenanceIntervalKm;
      vehicle.lastServiceWorkingHours = vehicle.workingHours;
    }
    if (type === 'TexnikKorik' && record.completed) {
      vehicle.lastInspectionDate = record.date;
      vehicle.nextInspectionDueDate = new Date(Date.now() + 180 * 24 * 3600 * 1000)
        .toISOString()
        .slice(0, 10);
    }
    if (setUnderMaintenance === true) {
      vehicle.status = 'Tamirda';
    } else if (setUnderMaintenance === false && vehicle.status === 'Tamirda') {
      vehicle.status = 'Faol';
    }

    pushNotification(state, {
      targetRole: 'dispetcher',
      title: `Texnik xizmat qayd etildi: ${vehicle.plateNumber}`,
      message: `${record.description} (${record.costUzs.toLocaleString('uz-UZ')} so‘m). Texnika holati: ${vehicle.status}.`,
      relatedId: record.id,
    });

    res.status(201).json({ record, ...buildPayload(saveSession(state)) });
  });

  app.patch('/api/maintenance/vehicles/:id', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const vehicle = state.vehicles.find((v) => v.id === req.params.id);
    if (!vehicle) return res.status(404).json({ error: 'Texnika topilmadi.' });

    const {
      mileageKm,
      workingHours,
      nextInspectionDueDate,
      nextServiceMileageKm,
      maintenanceIntervalKm,
      maintenanceIntervalHours,
      status,
    } = req.body ?? {};

    if (mileageKm !== undefined && Number.isFinite(Number(mileageKm)) && Number(mileageKm) >= 0) {
      vehicle.mileageKm = Math.round(Number(mileageKm));
    }
    if (workingHours !== undefined && Number.isFinite(Number(workingHours)) && Number(workingHours) >= 0) {
      vehicle.workingHours = Math.round(Number(workingHours));
    }
    if (typeof nextInspectionDueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(nextInspectionDueDate)) {
      vehicle.nextInspectionDueDate = nextInspectionDueDate;
    }
    if (nextServiceMileageKm !== undefined && Number.isFinite(Number(nextServiceMileageKm)) && Number(nextServiceMileageKm) >= 0) {
      vehicle.nextServiceMileageKm = Math.round(Number(nextServiceMileageKm));
    }
    if (maintenanceIntervalKm !== undefined && Number(maintenanceIntervalKm) >= 1000) {
      vehicle.maintenanceIntervalKm = Math.round(Number(maintenanceIntervalKm));
    }
    if (maintenanceIntervalHours !== undefined && Number(maintenanceIntervalHours) >= 50) {
      vehicle.maintenanceIntervalHours = Math.round(Number(maintenanceIntervalHours));
    }
    if (status && ['Faol', 'Zaxira', 'Buzilgan', 'Tamirda'].includes(status)) {
      vehicle.status = status as VehicleStatus;
    }

    res.json(buildPayload(saveSession(state)));
  });

  // 16. Landfill & Weighbridge Management endpoints
  app.post('/api/weighbridge/facilities', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { name, district, licenseCode, weighbridgeModel, dailyCapacityTons } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 3) {
      return res.status(400).json({ error: 'Poligon yoki yuk tushirish punkti nomini kiriting.' });
    }
    const facility = {
      id: `fac-${Date.now()}`,
      name: name.trim().slice(0, 120),
      district: typeof district === 'string' && district.trim() ? district.trim().slice(0, 80) : 'Toshkent viloyati',
      licenseCode:
        typeof licenseCode === 'string' && licenseCode.trim()
          ? licenseCode.trim().toUpperCase().slice(0, 30)
          : `POL-${Date.now().toString().slice(-4)}`,
      weighbridgeModel:
        typeof weighbridgeModel === 'string' && weighbridgeModel.trim()
          ? weighbridgeModel.trim().slice(0, 80)
          : 'CAS RW-60T Elektron tarozi',
      authorized: true,
      dailyCapacityTons: Number(dailyCapacityTons) > 0 ? Math.round(Number(dailyCapacityTons)) : 200,
      source: 'HAQIQIY' as const,
    };
    state.disposalFacilities.unshift(facility);
    res.status(201).json({ facility, ...buildPayload(saveSession(state)) });
  });

  app.post('/api/weighbridge/tickets', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { facilityId, vehicleId, routeId, grossWeightKg, tareWeightKg, operatorName, notes } =
      req.body ?? {};

    const facility = state.disposalFacilities.find((f) => f.id === facilityId && f.authorized);
    if (!facility) {
      return res.status(400).json({ error: 'Vakolatli poligon yoki yuk tushirish punkti tanlanmadi.' });
    }
    const vehicle = state.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return res.status(404).json({ error: 'Texnika topilmadi.' });

    const gross = Math.round(Number(grossWeightKg));
    const tare = Math.round(Number(tareWeightKg));
    if (!Number.isFinite(gross) || !Number.isFinite(tare) || gross <= tare || tare < 1500) {
      return res.status(400).json({
        error: 'Kirish vazni (brutto) chiqish vaznidan (tara >= 1 500 kg) katta bo‘lishi shart.',
      });
    }
    const netWeightKg = gross - tare;
    if (netWeightKg > vehicle.capacityKg * 1.25) {
      return res.status(400).json({
        error: `Netto vazn (${netWeightKg} kg) texnika konstruktiv sig‘imidan keskin oshgan. Tarozi qiymatlarini tekshiring.`,
      });
    }

    const linkedRoute = routeId
      ? state.routes.find((r) => r.id === routeId)
      : state.routes.find(
          (r) => r.vehicleId === vehicle.id && (r.status === 'Jarayonda' || r.status === 'Tasdiqlangan')
        );

    const nowIso = new Date().toISOString();
    const seq = String((state.weighbridgeTickets?.length ?? 0) + 1).padStart(4, '0');
    const receiptNumber = `WB-2026-${seq}`;

    const ticket = {
      id: `wbt-${Date.now()}`,
      receiptNumber,
      facilityId: facility.id,
      facilityName: facility.name,
      vehicleId: vehicle.id,
      vehiclePlate: vehicle.plateNumber,
      routeId: linkedRoute?.id ?? null,
      routeCode: linkedRoute?.code ?? null,
      driverId: vehicle.driverId,
      grossWeightKg: gross,
      tareWeightKg: tare,
      netWeightKg,
      operatorName:
        typeof operatorName === 'string' && operatorName.trim()
          ? operatorName.trim().slice(0, 80)
          : 'Poligon tarozi operatori',
      timestamp: nowIso,
      notes: typeof notes === 'string' ? notes.trim().slice(0, 200) : '',
      source: 'HAQIQIY' as const,
    };

    state.weighbridgeTickets.unshift(ticket);

    // Connect weighbridge unloading directly to vehicle payload capacity & subsequent route authorization
    if (linkedRoute) {
      linkedRoute.unloadEvents.push({
        id: `unl-wb-${Date.now()}`,
        timestamp: nowIso,
        unloadedKg: netWeightKg,
        facilityId: facility.id,
        facilityName: facility.name,
        receiptNumber,
        recordedByDriverId: vehicle.driverId ?? 'drv-unknown',
        measurementType: 'HAQIQIY',
      });
    }
    vehicle.totalUnloadedKg += netWeightKg;
    vehicle.currentLoadKg = 0;
    vehicle.isFull = false;

    pushNotification(state, {
      targetRole: 'dispetcher',
      title: `Poligon tarozi kvitansiyasi: ${receiptNumber}`,
      message: `${vehicle.plateNumber} — ${facility.name}: Brutto ${gross} kg, Tara ${tare} kg, Netto ${netWeightKg} kg. Texnika sig‘imi bo‘shatildi va keyingi reysga ruxsat berildi.`,
      relatedId: ticket.id,
    });

    res.status(201).json({ ticket, ...buildPayload(saveSession(state)) });
  });

  // 17. Telegram Mini App Auth & Status
  app.get('/api/telegram/status', (_req, res) => {
    res.json(getTelegramIntegrationStatus());
  });

  app.post('/api/telegram/auth', (req, res) => {
    const initData = String(req.body?.initData ?? '');
    const result = validateTelegramInitData(initData);
    if (!result.configured) {
      return res.status(503).json(result);
    }
    if (!result.valid) {
      return res.status(401).json(result);
    }
    res.json(result);
  });

  // 18. Government System Integration Readiness (Toza Makon Adapter + Safe Export/Import)
  app.get('/api/integrations/gov/status', (_req, res) => {
    res.json(getGovIntegrationStatus());
  });

  app.get('/api/integrations/export', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const scopeParam = String(req.query.scope ?? 'compliance');
    const formatParam = String(req.query.format ?? 'json');

    const scope: 'compliance' | 'routes' | 'weighbridge' =
      scopeParam === 'routes' || scopeParam === 'weighbridge' ? scopeParam : 'compliance';
    const format: 'json' | 'csv' = formatParam === 'csv' ? 'csv' : 'json';

    const exported = buildGovExportData(state, scope, format);
    state.govSyncAudit.unshift({
      id: `gov-${Date.now()}`,
      direction: 'Eksport',
      scope,
      format: format.toUpperCase() as 'JSON' | 'CSV',
      recordCount: exported.recordCount,
      actor: 'Administrator / Hududiy nazorat',
      timestamp: new Date().toISOString(),
      summary: `${scope} hisoboti (${exported.recordCount} yozuv) ${format.toUpperCase()} formatda eksport qilindi.`,
    });
    if (state.govSyncAudit.length > 30) state.govSyncAudit = state.govSyncAudit.slice(0, 30);
    saveSession(state);

    res.setHeader('Content-Type', exported.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send(exported.body);
  });

  app.post('/api/integrations/import', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const payload = req.body?.data;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ error: 'Import JSON obyekti topilmadi.' });
    }

    let importedCount = 0;
    const summaryParts: string[] = [];

    if (Array.isArray(payload.disposalFacilities)) {
      for (const f of payload.disposalFacilities.slice(0, 20)) {
        if (typeof f?.name === 'string' && f.name.trim().length >= 3) {
          const exists = state.disposalFacilities.some(
            (ex) => ex.licenseCode.toLowerCase() === String(f.licenseCode ?? '').toLowerCase()
          );
          if (!exists) {
            state.disposalFacilities.push({
              id: `fac-imp-${Date.now()}-${importedCount}`,
              name: f.name.trim().slice(0, 120),
              district: String(f.district ?? 'Toshkent').slice(0, 80),
              licenseCode: String(f.licenseCode ?? `IMP-${importedCount + 1}`).toUpperCase().slice(0, 30),
              weighbridgeModel: String(f.weighbridgeModel ?? 'Elektron tarozi').slice(0, 80),
              authorized: true,
              dailyCapacityTons: Number(f.dailyCapacityTons) > 0 ? Math.round(Number(f.dailyCapacityTons)) : 150,
              source: 'HAQIQIY',
            });
            importedCount += 1;
          }
        }
      }
      if (importedCount > 0) summaryParts.push(`${importedCount} ta poligon`);
    }

    if (Array.isArray(payload.tariffs)) {
      let tariffUpdates = 0;
      for (const t of payload.tariffs.slice(0, 20)) {
        const existing = state.tariffs.find((ex) => ex.code === String(t?.code ?? ''));
        const price = Number(t?.priceUzs);
        if (existing && Number.isFinite(price) && price >= 1000) {
          existing.priceUzs = Math.round(price);
          tariffUpdates += 1;
          importedCount += 1;
        }
      }
      if (tariffUpdates > 0) summaryParts.push(`${tariffUpdates} ta rasmiy tarif yangilandi`);
    }

    if (importedCount === 0) {
      return res.status(400).json({
        error: 'Import faylida yaroqli yangi poligon (disposalFacilities) yoki mavjud tarif kodi (tariffs) topilmadi.',
      });
    }

    state.govSyncAudit.unshift({
      id: `gov-imp-${Date.now()}`,
      direction: 'Import',
      scope: 'registry',
      format: 'JSON',
      recordCount: importedCount,
      actor: 'Administrator',
      timestamp: new Date().toISOString(),
      summary: `Tekshirilgan JSON import: ${summaryParts.join(', ')}.`,
    });

    res.json({ importedCount, ...buildPayload(saveSession(state)) });
  });

  // 19. Enterprise Management (Organizations, Staff Invitations, Role Management, Access Revocation, SaaS Pricing)
  app.post('/api/enterprise/organizations', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const {
      name,
      district,
      licenseCode,
      contactPhone,
      slaTargetPercent,
      subscriptionPlan,
      monthlySaasFeeUzs,
      commercialFeePerSpecialOrderPercent,
    } = req.body ?? {};

    if (typeof name !== 'string' || name.trim().length < 3) {
      return res.status(400).json({ error: 'Korxona nomini kamida 3 ta belgi bilan kiriting.' });
    }
    const plan: 'Pilot' | 'Standart' | 'Korporativ' =
      subscriptionPlan === 'Pilot' || subscriptionPlan === 'Korporativ'
        ? subscriptionPlan
        : 'Standart';
    const defaultFee = plan === 'Korporativ' ? 12500000 : plan === 'Standart' ? 6500000 : 2900000;

    const org = {
      id: `cmp-${Date.now()}`,
      name: name.trim().slice(0, 100),
      district: typeof district === 'string' && district.trim() ? district.trim().slice(0, 80) : 'Toshkent shahri',
      licenseCode:
        typeof licenseCode === 'string' && licenseCode.trim()
          ? licenseCode.trim().toUpperCase().slice(0, 30)
          : `TSH-SAN-${Date.now().toString().slice(-3)}`,
      slaTargetPercent:
        Number(slaTargetPercent) >= 70 && Number(slaTargetPercent) <= 100
          ? Math.round(Number(slaTargetPercent))
          : 95,
      contactPhone:
        typeof contactPhone === 'string' && contactPhone.trim()
          ? contactPhone.trim().slice(0, 30)
          : '+998 71 200 00 00',
      subscriptionPlan: plan,
      monthlySaasFeeUzs:
        Number(monthlySaasFeeUzs) >= 500000 ? Math.round(Number(monthlySaasFeeUzs)) : defaultFee,
      commercialFeePerSpecialOrderPercent:
        Number(commercialFeePerSpecialOrderPercent) >= 0 &&
        Number(commercialFeePerSpecialOrderPercent) <= 25
          ? Number(Number(commercialFeePerSpecialOrderPercent).toFixed(1))
          : 8,
      active: true,
      source: 'HAQIQIY' as const,
    };

    state.sanitationCompanies.push(org);
    res.status(201).json({ organization: org, ...buildPayload(saveSession(state)) });
  });

  app.patch('/api/enterprise/organizations/:id', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const org = state.sanitationCompanies.find((c) => c.id === req.params.id);
    if (!org) return res.status(404).json({ error: 'Korxona topilmadi.' });

    const { subscriptionPlan, monthlySaasFeeUzs, commercialFeePerSpecialOrderPercent, active } =
      req.body ?? {};
    if (subscriptionPlan && ['Pilot', 'Standart', 'Korporativ'].includes(subscriptionPlan)) {
      org.subscriptionPlan = subscriptionPlan;
    }
    if (monthlySaasFeeUzs !== undefined && Number(monthlySaasFeeUzs) >= 0) {
      org.monthlySaasFeeUzs = Math.round(Number(monthlySaasFeeUzs));
    }
    if (
      commercialFeePerSpecialOrderPercent !== undefined &&
      Number(commercialFeePerSpecialOrderPercent) >= 0 &&
      Number(commercialFeePerSpecialOrderPercent) <= 25
    ) {
      org.commercialFeePerSpecialOrderPercent = Number(
        Number(commercialFeePerSpecialOrderPercent).toFixed(1)
      );
    }
    if (typeof active === 'boolean') org.active = active;

    res.json(buildPayload(saveSession(state)));
  });

  app.post('/api/enterprise/staff/invite', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { companyId, fullName, contact, role } = req.body ?? {};
    const org = state.sanitationCompanies.find((c) => c.id === companyId);
    if (!org) return res.status(400).json({ error: 'Korxonani tanlang.' });
    if (typeof fullName !== 'string' || fullName.trim().length < 3) {
      return res.status(400).json({ error: 'Xodim F.I.Sh. ni kiriting.' });
    }
    if (typeof contact !== 'string' || contact.trim().length < 5) {
      return res.status(400).json({ error: 'Xodim telefon raqami yoki elektron pochtasini kiriting.' });
    }
    const validRoles: EnterpriseStaffRole[] = [
      'TashkilotAdmini',
      'Dispetcher',
      'Haydovchi',
      'Tahlilchi',
      'Kuzatuvchi',
    ];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: 'Xodim rolini tanlang.' });
    }

    const member = {
      id: `stf-${Date.now()}`,
      companyId: org.id,
      fullName: fullName.trim().slice(0, 80),
      contact: contact.trim().slice(0, 100),
      role: role as EnterpriseStaffRole,
      status: 'TaklifQilingan' as const,
      inviteCode: `OK-INV-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      invitedAt: new Date().toISOString(),
      revokedAt: null,
      source: 'HAQIQIY' as const,
    };

    state.enterpriseStaff.unshift(member);
    res.status(201).json({ member, ...buildPayload(saveSession(state)) });
  });

  app.patch('/api/enterprise/staff/:id', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const member = state.enterpriseStaff.find((s) => s.id === req.params.id);
    if (!member) return res.status(404).json({ error: 'Xodim topilmadi.' });

    const { role, status } = req.body ?? {};
    const validRoles: EnterpriseStaffRole[] = [
      'TashkilotAdmini',
      'Dispetcher',
      'Haydovchi',
      'Tahlilchi',
      'Kuzatuvchi',
    ];
    if (role && validRoles.includes(role)) {
      member.role = role;
    }
    if (status && ['TaklifQilingan', 'Faol', 'BekorQilingan'].includes(status)) {
      member.status = status;
      if (status === 'BekorQilingan') {
        member.revokedAt = new Date().toISOString();
      } else {
        member.revokedAt = null;
      }
    }

    res.json(buildPayload(saveSession(state)));
  });

  // 20. Gemini AI Operational Status & Model Configuration
  app.get('/api/ai/status', (_req, res) => {
    res.json({ aiStatus: getGeminiOperationalStatus() });
  });

  app.patch('/api/ai/config', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { activeModel, cacheEnabled, clearCache } = req.body ?? {};
    const aiStatus = updateGeminiConfig({
      activeModel: typeof activeModel === 'string' ? activeModel : undefined,
      cacheEnabled: typeof cacheEnabled === 'boolean' ? cacheEnabled : undefined,
      clearCache: clearCache === true,
    });
    appendAuditLog(state, {
      actorRole: 'dispetcher',
      action: 'AI_CONFIG_UPDATED',
      entityType: 'tizim',
      entityId: aiStatus.activeModel,
      summaryUz: `AI modeli sozlandi: ${aiStatus.activeModel}, kesh: ${aiStatus.cacheEnabled ? 'yoqilgan' : 'o‘chirilgan'}.`,
    });
    res.json(buildPayload(saveSession(state)));
  });

  // 21. Service Transparency & Resident Dispute Workflow
  app.post('/api/disputes', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const { householdId, requestId, routeId, stopId, reason, description } = req.body ?? {};

    const hh = state.households.find((h) => h.id === householdId);
    if (!hh) return res.status(400).json({ error: 'Xonadon topilmadi.' });
    if (typeof reason !== 'string' || reason.trim().length < 5) {
      return res.status(400).json({ error: 'E’tiroz sababini kamida 5 ta belgi bilan yozing.' });
    }

    const nowIso = new Date().toISOString();
    const reqItem = requestId ? state.requests.find((r) => r.id === requestId) : undefined;
    const cleanReason = reason.trim().slice(0, 400);
    const cleanDesc =
      typeof description === 'string' && description.trim()
        ? description.trim().slice(0, 500)
        : cleanReason;

    const dispute: ServiceDispute = {
      id: `dsp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      householdId: hh.id,
      requestId: reqItem?.id ?? null,
      routeId: typeof routeId === 'string' ? routeId : reqItem?.assignedRouteId ?? null,
      stopId: typeof stopId === 'string' ? stopId : null,
      reason: cleanReason,
      description: cleanDesc,
      status: 'Ochiq',
      evidenceRequestNote: null,
      dispatcherResolutionNote: null,
      correctiveRequestId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      resolvedAt: null,
      source: 'HAQIQIY',
    };

    if (!Array.isArray(state.disputes)) state.disputes = [];
    state.disputes.unshift(dispute);
    if (reqItem) {
      reqItem.disputeId = dispute.id;
    }

    pushNotification(state, {
      targetRole: 'dispetcher',
      title: 'Yangi xizmat e’tirozi (nizo)',
      message: `${hh.ownerName} (${hh.code}): "${dispute.reason.slice(0, 100)}" — tekshiruv yoki qayta xizmat talab etiladi.`,
      relatedId: dispute.id,
    });
    pushNotification(state, {
      targetRole: 'admin',
      title: 'Aholi e’tiroz bildirdi',
      message: `${hh.ownerName} (${hh.code}) haydovchi tasdig‘i yuzasidan nizo ochdi.`,
      relatedId: dispute.id,
    });
    appendAuditLog(state, {
      actorRole: 'aholi',
      action: 'DISPUTE_OPENED',
      entityType: 'nizo',
      entityId: dispute.id,
      newStatus: 'Ochiq',
      summaryUz: `${hh.code} (${hh.ownerName}) xizmat bo‘yicha nizo ochdi: ${dispute.reason.slice(0, 90)}`,
    });

    res.status(201).json({ dispute, ...buildPayload(saveSession(state)) });
  });

  app.patch('/api/disputes/:id', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    const dispute = (state.disputes ?? []).find((d) => d.id === req.params.id);
    if (!dispute) return res.status(404).json({ error: 'E’tiroz topilmadi.' });

    const { status, dispatcherNote, dispatcherResolutionNote, assignCorrectiveService } = req.body ?? {};
    const validStatuses: DisputeStatus[] = [
      'Ochiq',
      'DalilSoraldi',
      'TuzatuvchiReys',
      'HalQilindi',
    ];

    const prevStatus = dispute.status;
    if (status && validStatuses.includes(status)) {
      dispute.status = status as DisputeStatus;
    }
    const resolvedNoteText =
      typeof dispatcherResolutionNote === 'string' && dispatcherResolutionNote.trim()
        ? dispatcherResolutionNote.trim().slice(0, 350)
        : typeof dispatcherNote === 'string' && dispatcherNote.trim()
          ? dispatcherNote.trim().slice(0, 350)
          : null;

    if (resolvedNoteText) {
      dispute.dispatcherResolutionNote = resolvedNoteText;
    }
    if (dispute.status === 'DalilSoraldi') {
      dispute.evidenceRequestNote =
        resolvedNoteText ?? 'Haydovchidan GPS va foto-dalil taqdim etish so‘raldi.';
    }
    dispute.updatedAt = new Date().toISOString();

    const hh = state.households.find((h) => h.id === dispute.householdId);
    if ((dispute.status === 'TuzatuvchiReys' || assignCorrectiveService === true) && hh) {
      dispute.status = 'TuzatuvchiReys';
      // Re-queue corrective priority pickup preserving earliest deadline
      const nowIso = new Date().toISOString();
      const urgentDeadline = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
      const corrReq = {
        id: `req-corr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        householdId: hh.id,
        mahallaId: hh.mahallaId,
        streetId: hh.streetId,
        estimatedKg: Math.max(25, hh.avgWasteKg),
        quantityLabel: `${Math.max(25, hh.avgWasteKg)} kg (qayta xizmat)`,
        notes: `E’tiroz (${dispute.id}) asosida tayinlangan tuzatuvchi yig‘im: ${dispute.dispatcherResolutionNote ?? dispute.reason}`,
        status: 'Kutilmoqda' as const,
        mandatoryDeadline:
          Date.parse(hh.mandatoryDeadline) < Date.parse(urgentDeadline)
            ? hh.mandatoryDeadline
            : urgentDeadline,
        createdAt: nowIso,
        source: 'HAQIQIY' as const,
        measurementSource: 'TAXMINIY' as const,
      };
      state.requests.unshift(corrReq);
      hh.requiresPickup = true;
      dispute.correctiveRequestId = corrReq.id;

      pushNotification(state, {
        targetRole: 'aholi',
        householdId: hh.id,
        title: 'Qayta xizmat tayinlandi',
        message: `E’tirozingiz qabul qilindi. Xonadoningiz uchun ustuvor qayta yig‘im navbatga qo‘shildi (${corrReq.id}).`,
        relatedId: dispute.id,
      });
    } else if (hh) {
      pushNotification(state, {
        targetRole: 'aholi',
        householdId: hh.id,
        title: `E’tiroz holati yangilandi`,
        message: `E’tirozingiz "${dispute.status}" holatiga o‘tkazildi.${dispute.dispatcherResolutionNote ? ` Izoh: ${dispute.dispatcherResolutionNote}` : ''}`,
        relatedId: dispute.id,
      });
    }

    if (dispute.status === 'HalQilindi') {
      dispute.resolvedAt = new Date().toISOString();
    }

    appendAuditLog(state, {
      actorRole: 'dispetcher',
      action: 'DISPUTE_UPDATED',
      entityType: 'nizo',
      entityId: dispute.id,
      previousStatus: prevStatus,
      newStatus: dispute.status,
      summaryUz: `E’tiroz (${dispute.id}) holati ${prevStatus} → ${dispute.status} ga o‘zgartirildi.`,
    });

    res.json({ dispute, ...buildPayload(saveSession(state)) });
  });

  // 22. Admin Backup & Recovery Snapshot Export
  app.get('/api/admin/backup', (req, res) => {
    const sid = getOrIssueSessionId(req, res);
    const state = loadOrCreateSession(sid);
    appendAuditLog(state, {
      actorRole: 'admin',
      action: 'BACKUP_EXPORTED',
      entityType: 'tizim',
      entityId: sid,
      summaryUz: `Sessiya zaxira nusxasi (JSON) yuklab olindi (${state.territoryId}).`,
    });
    saveSession(state);
    const filename = `olibket-backup-${state.territoryId}-${new Date().toISOString().slice(0, 10)}.json`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify({ exportedAt: new Date().toISOString(), environment: 'DEMO_ISOLATED_SESSION', state }, null, 2));
  });

  // Never let unmatched /api/* routes fall through to SPA index.html (which would return 200 HTML)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API yo‘nalishi topilmadi.' });
  });

  app.get('/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  // Serve built dist/ only when running in production AND dist/index.html actually exists;
  // otherwise mount Vite dev middleware so dev previews never hit ENOENT on dist/index.html.
  const distPath = path.resolve(process.cwd(), 'dist');
  const distIndexPath = path.join(distPath, 'index.html');
  const useStaticDist =
    (process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE)) &&
    fs.existsSync(distIndexPath);

  if (!useStaticDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(distIndexPath);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OlibKet server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start OlibKet server:', err);
  process.exit(1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createSeedState } from './seed.ts';
import {
  DEFAULT_LEGAL_COMPLIANCE_CONFIG,
  computeHouseholdEffectiveDeadlineIso,
  computeLegalComplianceReport,
  computeNextDeadlineAfterActualCollection,
  getEffectiveIntervalDays,
} from './compliance.ts';
import { buildPendingObligations, generateCapacityAwareRoutes } from './planner.ts';
import { computeFleetMaintenanceSummary, isVehicleEligibleForRouting } from './maintenance.ts';
import { computeEnterpriseSummary, generateHouseholdQrToken, haversineMeters } from './enterprise.ts';
import { validateTelegramInitData } from '../../server/telegram.ts';
import { buildGovExportData, getGovIntegrationStatus } from '../../server/govAdapter.ts';

test('VMQ 95/648 Legal Compliance Engine enforces statutory intervals and stricter local schedule override', () => {
  assert.equal(getEffectiveIntervalDays('shahar_xonadon', null).effectiveIntervalDays, 3);
  assert.equal(getEffectiveIntervalDays('boshqa_xonadon', null).effectiveIntervalDays, 7);
  assert.equal(getEffectiveIntervalDays('shahar_punkt', null).effectiveIntervalDays, 1);
  assert.equal(getEffectiveIntervalDays('boshqa_punkt', null).effectiveIntervalDays, 2);

  // Stricter local schedule (2 days < 3 statutory days) overrides statutory maximum
  const stricter = getEffectiveIntervalDays('shahar_xonadon', 2);
  assert.equal(stricter.effectiveIntervalDays, 2);
  assert.equal(stricter.usesStricterLocalSchedule, true);

  // Lax local schedule (5 days > 3 statutory days) is strictly capped at statutory maximum (3 days)
  const lax = getEffectiveIntervalDays('shahar_xonadon', 5);
  assert.equal(lax.effectiveIntervalDays, 3);
  assert.equal(lax.usesStricterLocalSchedule, false);
});

test('Mandatory legal deadline overrides demand thresholds even when requiresPickup is false', () => {
  const state = createSeedState('test-legal-override');
  const hh = state.households[0];
  hh.requiresPickup = false;
  hh.lastCollectedAt = new Date(Date.now() - 4 * 24 * 3600 * 1000).toISOString(); // 4 days ago (> 3 day limit)
  hh.mandatoryDeadline = new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString(); // stale future stored deadline

  const effectiveIso = computeHouseholdEffectiveDeadlineIso(hh, DEFAULT_LEGAL_COMPLIANCE_CONFIG);
  assert.ok(Date.parse(effectiveIso) < Date.now(), 'Effective deadline must reflect overdue 3-day VMQ 95/648 limit');

  const obligations = buildPendingObligations(state, { includeScheduledHouseholds: true });
  assert.ok(
    obligations.some((o) => o.targetId === hh.id),
    'Overdue household must enter planner queue even when requiresPickup=false'
  );

  // Only verified pickup advances deadline by the point's exact effective interval
  const nowMs = Date.now();
  const { effectiveIntervalDays } = getEffectiveIntervalDays(
    hh.serviceCategory ?? 'shahar_xonadon',
    hh.localScheduleIntervalDays,
    DEFAULT_LEGAL_COMPLIANCE_CONFIG
  );
  const nextIso = computeNextDeadlineAfterActualCollection(hh, nowMs, DEFAULT_LEGAL_COMPLIANCE_CONFIG);
  assert.ok(Date.parse(nextIso) >= nowMs + effectiveIntervalDays * 24 * 3600 * 1000 - 1000);
});

test('Fleet Maintenance blocks Tamirda and Buzilgan vehicles from receiving new routes', () => {
  const state = createSeedState('test-maint-block');
  const primaryVeh = state.vehicles.find((v) => v.type === 'Maishiy');
  assert.ok(primaryVeh);
  primaryVeh.status = 'Tamirda';

  assert.equal(isVehicleEligibleForRouting(primaryVeh), false);

  const plan = generateCapacityAwareRoutes(state, {
    preferredVehicleId: primaryVeh.id,
    includeScheduledHouseholds: true,
  });
  assert.ok(
    plan.proposedRoutes.every((r) => r.vehicleId !== primaryVeh.id),
    'Planner must never assign routes to a vehicle in Tamirda status'
  );

  const maintSummary = computeFleetMaintenanceSummary(state);
  const rem = maintSummary.reminders.find((r) => r.vehicleId === primaryVeh.id);
  assert.equal(rem?.blocksRouting, true);
  assert.ok(maintSummary.methodologyDisclosureUz.includes('predictive maintenance'));
});

test('Household QR tokens are deterministic, unique, and contain zero PII', () => {
  const state = createSeedState('test-qr');
  const seen = new Set<string>();
  for (const hh of state.households) {
    assert.ok(hh.qrToken.startsWith('OK-HH-'));
    assert.ok(!hh.qrToken.includes(hh.phone), 'QR token must never contain phone number');
    assert.ok(!hh.qrToken.includes(hh.ownerName), 'QR token must never contain owner name');
    assert.equal(seen.has(hh.qrToken), false, `Duplicate QR token detected: ${hh.qrToken}`);
    seen.add(hh.qrToken);
  }
  const t1 = generateHouseholdQrToken('CHB-001', 'hh-1');
  const t2 = generateHouseholdQrToken('CHB-001', 'hh-1');
  assert.equal(t1, t2);
});

test('Telegram HMAC-SHA256 initData validation rejects missing config, tampered hashes, and expired timestamps, and accepts valid signatures', () => {
  // Missing bot token -> honestly reports not configured
  const unconf = validateTelegramInitData('auth_date=1700000000&hash=abc', '');
  assert.equal(unconf.configured, false);
  assert.equal(unconf.valid, false);

  // Build cryptographically valid Telegram initData
  const botToken = '123456:TEST_BOT_TOKEN_ONLY_FOR_UNIT_TEST';
  const nowSec = Math.floor(Date.now() / 1000);
  const userJson = JSON.stringify({ id: 777001, first_name: 'Alisher', username: 'alisher_uz' });
  const params = new URLSearchParams({
    auth_date: String(nowSec),
    query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
    user: userJson,
  });
  const dataCheckString = Array.from(params.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const validHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  params.set('hash', validHash);

  const ok = validateTelegramInitData(params.toString(), botToken, 86400, nowSec);
  assert.equal(ok.configured, true);
  assert.equal(ok.valid, true);
  assert.equal(ok.user?.id, 777001);

  // Tampered hash fails
  const badParams = new URLSearchParams(params.toString());
  badParams.set('hash', '0'.repeat(64));
  const bad = validateTelegramInitData(badParams.toString(), botToken, 86400, nowSec);
  assert.equal(bad.valid, false);

  // Expired auth_date fails (> 24h)
  const expired = validateTelegramInitData(params.toString(), botToken, 86400, nowSec + 90000);
  assert.equal(expired.valid, false);
});

test('Enterprise summary strictly separates OlibKet SaaS revenue from official sanitation tariffs and supports company isolation', () => {
  const state = createSeedState('test-enterprise');
  const allSummary = computeEnterpriseSummary(state, null);
  assert.equal(allSummary.companies.length, 2);
  assert.ok(allSummary.totals.olibketTotalPlatformRevenueUzs > 0);
  assert.ok(allSummary.totals.officialTotalSanitationTariffRevenueUzs > 0);
  assert.notEqual(
    allSummary.totals.olibketTotalPlatformRevenueUzs,
    allSummary.totals.officialTotalSanitationTariffRevenueUzs
  );

  // Company-level isolation
  const single = computeEnterpriseSummary(state, state.sanitationCompanies[0].id);
  assert.equal(single.companies.length, 1);
  assert.equal(single.companies[0].companyId, state.sanitationCompanies[0].id);
});

test('Gov adapter honestly discloses unconfigured state and neutralizes CSV formula injection', () => {
  const status = getGovIntegrationStatus();
  assert.equal(status.tozaMakonConfigured, false);
  assert.equal(status.connectionState, 'SOZLANMAGAN');
  assert.ok(status.documentedAdapters.length >= 3);

  const state = createSeedState('test-gov-csv');
  state.streets[0].name = '=cmd|"/C calc"!A0';
  const exported = buildGovExportData(state, 'compliance', 'csv');
  assert.ok(exported.body.includes("'=cmd|"), 'CSV export must neutralize leading formula characters');
  assert.ok(!exported.body.includes(state.households[0].phone), 'Gov export must strip resident phone PII');
  assert.ok(!exported.body.includes(state.households[0].ownerName), 'Gov export must strip resident owner PII');

  const compReport = computeLegalComplianceReport(state);
  assert.equal(compReport.totalPoints, state.households.length);
  assert.ok(haversineMeters(41.285, 69.205, 41.285, 69.205) === 0);
});

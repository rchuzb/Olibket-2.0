import { useEffect, useState } from 'react';
import { Building, Lock, ShieldCheck, Truck } from 'lucide-react';
import type { AppState } from '../shared/types';
import type { RegionalMonitoringOverview } from '../shared/regional';
import { api } from '../lib/api';
import { formatDateTime, formatKg, formatNumber } from '../lib/format';

interface RegionalMonitoringPageProps {
  state: AppState;
  onError: (msg: string) => void;
}

export function RegionalMonitoringPage({ state, onError }: RegionalMonitoringPageProps) {
  const [authorized, setAuthorized] = useState(false);
  const [overview, setOverview] = useState<RegionalMonitoringOverview | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!authorized) return;
    let active = true;
    setLoading(true);
    api
      .getRegionalOverview(true)
      .then((res) => {
        if (active) setOverview(res.overview);
      })
      .catch((err) => {
        if (active) {
          onError(err instanceof Error ? err.message : 'Hududiy ma’lumotlarni yuklashda xatolik');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authorized, state.updatedAt, onError]);

  if (!authorized) {
    return (
      <div className="max-w-2xl mx-auto py-8">
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#ECFDF3] border border-[#BBF7D0] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium text-[#15803D]">
                Cheklangan kirish · Davlat va hududiy nazorat moduli
              </p>
              <h1 className="font-display text-2xl font-bold text-[#0F1F17]">
                Hududiy monitoring paneli
              </h1>
            </div>
          </div>

          <p className="text-sm text-[#42584C] leading-relaxed">
            Ushbu bo‘lim faqat vakolatli hududiy administratorlar va tuman ekologiya nazoratchilari uchun mo‘ljallangan. Unda sanitar tozalash korxonalari, tuman va mahallalar SLA bajarilishi, muddati o‘tgan majburiyatlar, avtopark tayyorligi hamda shikoyatlar tahlili jamlanadi.
          </p>

          <div className="p-4 rounded-lg bg-[#F7FAF8] border border-[#E7F0EA] text-xs text-[#374B40] space-y-1">
            <p className="font-semibold text-[#14532D]">Demo sessiya vakolati:</p>
            <p>
              Server <code className="font-mono">/api/regional/overview</code> yo‘nalishida vakolat sarlavhasini tekshiradi. Quyidagi tugma orqali vakolatli hududiy administrator ko‘rinishiga kirishingiz mumkin.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setAuthorized(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>Vakolatli hududiy administrator sifatida kirish</span>
          </button>
        </section>
      </div>
    );
  }

  if (loading && !overview) {
    return (
      <div className="bg-white border border-[#DCE7E0] rounded-xl p-8 text-center text-sm text-[#42584C]">
        Hududiy monitoring hisoboti yuklanmoqda...
      </div>
    );
  }

  if (!overview) return null;

  const { districtSummary } = overview;
  const activeUrgentItems = state.urgentQueue.filter((u) => !u.resolvedRouteId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            Vakolatli hududiy administrator · Toshkent shahri sanitariya nazorati
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            {overview.regionName}
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            Sanitar korxonalar, mahallalar qamrovi, SLA intizomi, muddati o‘tgan majburiyatlar, avtopark holati va ekologik natijalar.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setAuthorized(false);
            setOverview(null);
          }}
          className="px-3.5 py-2 text-xs font-semibold text-[#374B40] bg-white hover:bg-[#F7FAF8] border border-[#DCE7E0] rounded-lg cursor-pointer self-start lg:self-auto whitespace-nowrap"
        >
          Vakolatli rejimdan chiqish
        </button>
      </div>

      {/* Regional Executive KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs text-[#526B5D]">Hududiy qamrov va aholi</p>
          <p className="font-display text-3xl font-bold text-[#15803D] tabular-nums mt-1">
            {districtSummary.averageCoveragePercent}%
          </p>
          <p className="text-xs text-[#42584C] tabular-nums mt-1">
            {districtSummary.totalMahallas} mahalla · {formatNumber(districtSummary.totalHouseholds)} xonadon · {formatNumber(districtSummary.totalResidents)} kishi
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs text-[#526B5D]">Muddati o‘tgan majburiyatlar</p>
          <p className={`font-display text-3xl font-bold tabular-nums mt-1 ${districtSummary.totalOverdueObligations > 0 ? 'text-purple-700' : 'text-emerald-700'}`}>
            {districtSummary.totalOverdueObligations} ta
          </p>
          <p className="text-xs text-[#42584C] tabular-nums mt-1">
            Shoshilinch navbat: <strong>{districtSummary.unresolvedUrgentQueueCount} ta</strong>
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#526B5D]">
            <span>Hududiy avtopark tayyorligi</span>
            <Truck className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
          </div>
          <p className="font-display text-3xl font-bold text-[#0F1F17] tabular-nums mt-1">
            {districtSummary.operationalVehiclesCount} / {districtSummary.operationalVehiclesCount + districtSummary.brokenVehiclesCount}
          </p>
          <p className="text-xs text-[#42584C] tabular-nums mt-1">
            Nosoz / ta’mirda: <strong className={districtSummary.brokenVehiclesCount > 0 ? 'text-red-700' : ''}>{districtSummary.brokenVehiclesCount} ta</strong>
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs text-[#526B5D]">Shikoyatlar va ekologiya</p>
          <p className="font-display text-3xl font-bold text-[#0F1F17] tabular-nums mt-1">
            {districtSummary.openComplaintsCount} ochiq
          </p>
          <p className="text-xs text-[#42584C] tabular-nums mt-1">
            Hal qilingan: {districtSummary.resolvedComplaintsCount} · CO2 tejami: {districtSummary.projectedDailyCo2AvoidedKg} kg/kun
          </p>
        </div>
      </div>

      {/* Sanitation Companies Performance */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Building className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
          <h2 className="font-display text-lg font-bold text-[#0F1F17]">
            Sanitar tozalash korxonalari reytingi ({overview.companies.length})
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {overview.companies.map((c) => (
            <article key={c.companyId} className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-mono text-[#526B5D]">
                    Litsenziya: {c.licenseCode} · {c.district}
                  </p>
                  <h3 className="font-display text-lg font-bold text-[#0F1F17]">{c.companyName}</h3>
                </div>
                <span className={`text-xs font-semibold ${c.slaMet ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {c.slaMet ? 'SLA bajarilgan' : `SLA maqsadi: ${c.slaTargetPercent}%`}
                </span>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#526B5D]">Xizmat qamrovi ({c.servedHouseholds}/{c.totalHouseholds} uy)</span>
                  <span className="font-mono font-semibold tabular-nums">{c.actualCoveragePercent}%</span>
                </div>
                <div className="h-2 bg-[#EEF5F0] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${c.slaMet ? 'bg-[#15803D]' : 'bg-amber-600'}`}
                    style={{ width: `${c.actualCoveragePercent}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E7F0EA] text-xs">
                <div>
                  <p className="text-[11px] text-[#526B5D]">Muddati o‘tgan</p>
                  <p className={`font-mono font-bold tabular-nums ${c.overdueObligationsCount > 0 ? 'text-purple-700' : 'text-[#0F1F17]'}`}>
                    {c.overdueObligationsCount} ta
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#526B5D]">Texnika</p>
                  <p className="font-mono font-bold tabular-nums text-[#0F1F17]">
                    {c.fleetOperational}/{c.fleetTotal} shay
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#526B5D]">Ochiq shikoyat</p>
                  <p className="font-mono font-bold tabular-nums text-[#0F1F17]">{c.openComplaintsCount} ta</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#526B5D]">Yig‘im (Haqiqiy / DEMO)</p>
                  <p className="font-mono font-bold tabular-nums text-[#14532D]">
                    {formatKg(c.actualWasteCollectedKg)} / {formatKg(c.demoWasteCollectedKg)}
                  </p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Mahalla Compliance Table */}
      <section className="bg-white border border-[#DCE7E0] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E7F0EA]">
          <h2 className="font-display text-base font-bold text-[#0F1F17]">
            Mahallalar bo‘yicha SLA va sanitariya nazorati
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Mahalla</th>
                <th className="py-2.5 px-4 font-medium">Tuman</th>
                <th className="py-2.5 px-4 font-medium">Sanitar korxona</th>
                <th className="py-2.5 px-4 font-medium text-right">Qamrov</th>
                <th className="py-2.5 px-4 font-medium text-right">Kechikkan</th>
                <th className="py-2.5 px-4 font-medium text-right">Shikoyat</th>
                <th className="py-2.5 px-4 font-medium">Joriy holat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7F0EA]">
              {overview.mahallaCompliance.map((m) => (
                <tr key={m.mahallaId} className="hover:bg-[#FAFCFB]">
                  <td className="py-2.5 px-4 font-semibold text-[#0F1F17]">{m.mahallaName}</td>
                  <td className="py-2.5 px-4 text-[#42584C]">{m.district}</td>
                  <td className="py-2.5 px-4 text-[#42584C]">{m.companyName}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right">
                    {m.coveragePercent}% (maqsad {m.slaTargetPercent}%)
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right font-semibold text-purple-700">
                    {m.overdueCount}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right">{m.openComplaintsCount}</td>
                  <td
                    className={`py-2.5 px-4 font-semibold ${
                      m.statusLabelUz.includes('Muddati')
                        ? 'text-purple-700'
                        : m.statusLabelUz.includes('Yig‘im zarur')
                          ? 'text-red-700'
                          : m.statusLabelUz.includes('Texnika')
                            ? 'text-blue-700'
                            : m.statusLabelUz.includes('to‘planmoqda')
                              ? 'text-amber-700'
                              : 'text-[#14532D]'
                    }`}
                  >
                    {m.statusLabelUz}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Unresolved Urgent Queue Audit */}
      {activeUrgentItems.length > 0 && (
        <section className="bg-red-50 border border-red-200 rounded-xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-red-950">
            Shoshilinch navbatdagi bajarilmagan majburiyatlar ({activeUrgentItems.length})
          </h2>
          <div className="divide-y divide-red-200 text-xs">
            {activeUrgentItems.slice(0, 10).map((item) => (
              <div key={item.id} className="py-2 flex flex-wrap justify-between gap-2 text-red-900">
                <span>
                  <strong>{item.label}</strong> ({item.sourceRouteCode}) — {item.reason}
                </span>
                <span className="font-mono tabular-nums">
                  {formatKg(item.estimatedKg)} · Muddat: {formatDateTime(item.mandatoryDeadline)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

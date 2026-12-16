import { useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { AppState } from '../shared/types';
import {
  getDefaultSimulationParams,
  runRouteComparisonSimulation,
  type SimulationParams,
} from '../shared/simulator';
import { formatKg, formatNumber, formatUzs } from '../lib/format';

interface SimulatorPageProps {
  state: AppState;
}

export function SimulatorPage({ state }: SimulatorPageProps) {
  const defaults = useMemo(() => getDefaultSimulationParams(state), [state]);
  const [params, setParams] = useState<SimulationParams>(defaults);

  const result = useMemo(
    () => runRouteComparisonSimulation(state, params),
    [state, params]
  );

  const handleReset = () => setParams(defaults);

  const comparisonRows: Array<{
    label: string;
    conventional: string;
    optimized: string;
    delta: string;
    positive: boolean | null;
  }> = [
    {
      label: 'Reyslar soni',
      conventional: `${result.conventional.tripsCount} ta`,
      optimized: `${result.optimized.tripsCount} ta`,
      delta:
        result.deltas.tripsSaved > 0
          ? `−${result.deltas.tripsSaved} reys`
          : result.deltas.tripsSaved === 0
            ? '0 reys'
            : `+${Math.abs(result.deltas.tripsSaved)} reys`,
      positive: result.deltas.tripsSaved > 0 ? true : result.deltas.tripsSaved === 0 ? null : false,
    },
    {
      label: 'Xizmat ko‘rsatilgan xonadonlar',
      conventional: `${formatNumber(result.conventional.householdsServed)} ta (+${result.conventional.businessStopsServed} biznes)`,
      optimized: `${formatNumber(result.optimized.householdsServed)} ta (+${result.optimized.businessStopsServed} biznes)`,
      delta: 'Teng qamrov (100% mos)',
      positive: null,
    },
    {
      label: 'Yig‘ilgan chiqindi vazni',
      conventional: formatKg(result.conventional.wasteCollectedKg),
      optimized: formatKg(result.optimized.wasteCollectedKg),
      delta: 'Bir xil yuklama',
      positive: null,
    },
    {
      label: 'Jami masofa',
      conventional: `${result.conventional.totalDistanceKm} km`,
      optimized: `${result.optimized.totalDistanceKm} km`,
      delta:
        result.deltas.distanceSavedKm >= 0
          ? `−${result.deltas.distanceSavedKm} km`
          : `+${Math.abs(result.deltas.distanceSavedKm)} km`,
      positive: result.deltas.distanceSavedKm > 0 ? true : result.deltas.distanceSavedKm === 0 ? null : false,
    },
    {
      label: 'Texnika sig‘imidan foydalanish',
      conventional: `${result.conventional.vehicleUtilizationPercent}%`,
      optimized: `${result.optimized.vehicleUtilizationPercent}%`,
      delta:
        result.deltas.utilizationGainPercent >= 0
          ? `+${result.deltas.utilizationGainPercent}%`
          : `${result.deltas.utilizationGainPercent}%`,
      positive: result.deltas.utilizationGainPercent > 0 ? true : result.deltas.utilizationGainPercent === 0 ? null : false,
    },
    {
      label: 'Yoqilg‘i sarfi (dizel)',
      conventional: `${result.conventional.fuelConsumedL} L`,
      optimized: `${result.optimized.fuelConsumedL} L`,
      delta:
        result.deltas.fuelSavedL >= 0
          ? `−${result.deltas.fuelSavedL} L`
          : `+${Math.abs(result.deltas.fuelSavedL)} L`,
      positive: result.deltas.fuelSavedL > 0 ? true : result.deltas.fuelSavedL === 0 ? null : false,
    },
    {
      label: 'Yoqilg‘i xarajatlari',
      conventional: formatUzs(result.conventional.fuelCostUzs),
      optimized: formatUzs(result.optimized.fuelCostUzs),
      delta:
        result.deltas.fuelCostSavedUzs >= 0
          ? `−${formatUzs(result.deltas.fuelCostSavedUzs)}`
          : `+${formatUzs(Math.abs(result.deltas.fuelCostSavedUzs))}`,
      positive: result.deltas.fuelCostSavedUzs > 0 ? true : result.deltas.fuelCostSavedUzs === 0 ? null : false,
    },
    {
      label: 'Jami operatsion xarajatlar',
      conventional: formatUzs(result.conventional.operationalExpensesUzs),
      optimized: formatUzs(result.optimized.operationalExpensesUzs),
      delta:
        result.deltas.operationalSavingsUzs >= 0
          ? `−${formatUzs(result.deltas.operationalSavingsUzs)}`
          : `+${formatUzs(Math.abs(result.deltas.operationalSavingsUzs))}`,
      positive: result.deltas.operationalSavingsUzs > 0 ? true : result.deltas.operationalSavingsUzs === 0 ? null : false,
    },
    {
      label: `Taxminiy CO2 chiqindisi (${params.co2KgPerLiter} kg/L)`,
      conventional: `${result.conventional.estimatedCo2Kg} kg`,
      optimized: `${result.optimized.estimatedCo2Kg} kg`,
      delta:
        result.deltas.co2AvoidedKg >= 0
          ? `−${result.deltas.co2AvoidedKg} kg CO2`
          : `+${Math.abs(result.deltas.co2AvoidedKg)} kg CO2`,
      positive: result.deltas.co2AvoidedKg > 0 ? true : result.deltas.co2AvoidedKg === 0 ? null : false,
    },
    {
      label: 'Tugallanmagan majburiyatlar',
      conventional: `${result.conventional.unfinishedObligationsCount} ta`,
      optimized: `${result.optimized.unfinishedObligationsCount} ta`,
      delta: 'Sig‘imdan katta nuqtalar',
      positive: null,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            Deterministik taqqoslash modeli · Prognoz va haqiqiy ma’lumotlar alohida
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            AI samaradorlik simulyatori
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            An’anaviy (qo‘lda) dispetcherlikni OlibKet AI optimallashtirilgan rejalashtiruvi bilan teng xizmat qamrovida yonma-yon taqqoslang.
          </p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#374B40] bg-white hover:bg-[#ECFDF3] border border-[#DCE7E0] rounded-lg cursor-pointer whitespace-nowrap self-start lg:self-auto"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Standart parametrlarga tiklash</span>
        </button>
      </div>

      {/* Equivalent Coverage & Consistent Daily Demand Snapshot Banner */}
      <div className="bg-[#ECFDF3] border border-[#BBF7D0] rounded-xl p-4 space-y-3">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs text-[#14532D] space-y-0.5">
            <p className="font-semibold">
              Teng xizmat qamrovi va barqaror kunlik talab kesimi: har ikki ssenariy aynan {formatNumber(result.optimized.householdsServed)} ta xonadon va {result.optimized.businessStopsServed} ta biznes nuqtasiga ({formatKg(result.optimized.wasteCollectedKg)}) xizmat ko‘rsatadi.
            </p>
            <p className="text-[#166534]">
              Marshrutlarni tasdiqlash kunlik umumiy talabni kamaytirmaydi — kutilayotgan, tasdiqlangan, ijrodagi va yakunlangan nuqtalar takrorlanishsiz yagona kesimda jamlanadi.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-[#BBF7D0] text-xs">
          <div className="bg-white/90 border border-[#BBF7D0] rounded-lg px-3 py-2">
            <p className="text-[10px] text-[#526B5D]">Jami yagona nuqta</p>
            <p className="font-mono font-bold text-sm text-[#0F1F17] tabular-nums">
              {formatNumber(result.demandSnapshot.totalUniquePoints)} ta
            </p>
          </div>
          <div className="bg-white/90 border border-[#BBF7D0] rounded-lg px-3 py-2">
            <p className="text-[10px] text-[#526B5D]">Kutilmoqda</p>
            <p className="font-mono font-bold text-sm text-amber-700 tabular-nums">
              {formatNumber(result.demandSnapshot.pendingCount)} ta
            </p>
          </div>
          <div className="bg-white/90 border border-[#BBF7D0] rounded-lg px-3 py-2">
            <p className="text-[10px] text-[#526B5D]">Tasdiqlangan</p>
            <p className="font-mono font-bold text-sm text-[#14532D] tabular-nums">
              {formatNumber(result.demandSnapshot.approvedCount)} ta
            </p>
          </div>
          <div className="bg-white/90 border border-[#BBF7D0] rounded-lg px-3 py-2">
            <p className="text-[10px] text-[#526B5D]">Ijroda (Jarayonda)</p>
            <p className="font-mono font-bold text-sm text-blue-700 tabular-nums">
              {formatNumber(result.demandSnapshot.activeCount)} ta
            </p>
          </div>
          <div className="bg-white/90 border border-[#BBF7D0] rounded-lg px-3 py-2">
            <p className="text-[10px] text-[#526B5D]">Bugun yakunlangan</p>
            <p className="font-mono font-bold text-sm text-emerald-700 tabular-nums">
              {formatNumber(result.demandSnapshot.completedCount)} ta
            </p>
          </div>
        </div>
      </div>

      {/* Interactive Parameters + Key Deltas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-4 bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[#0F1F17]">
              Simulyatsiya parametrlari
            </h2>
          </div>

          <div className="space-y-3.5 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="sim-demand" className="font-medium text-[#374B40]">
                  Talab koeffitsiyenti (yuklama)
                </label>
                <span className="font-mono font-bold text-[#14532D] tabular-nums">
                  {Math.round(params.demandMultiplier * 100)}%
                </span>
              </div>
              <input
                id="sim-demand"
                type="range"
                min={0.6}
                max={1.6}
                step={0.05}
                value={params.demandMultiplier}
                onChange={(e) =>
                  setParams((p) => ({ ...p, demandMultiplier: Number(e.target.value) }))
                }
                className="w-full accent-[#15803D]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="sim-cap" className="font-medium text-[#374B40]">
                  Texnika yuk sig‘imi (kg)
                </label>
                <span className="font-mono font-bold text-[#14532D] tabular-nums">
                  {formatKg(params.vehicleCapacityKg)}
                </span>
              </div>
              <input
                id="sim-cap"
                type="range"
                min={2000}
                max={6000}
                step={200}
                value={params.vehicleCapacityKg}
                onChange={(e) =>
                  setParams((p) => ({ ...p, vehicleCapacityKg: Number(e.target.value) }))
                }
                className="w-full accent-[#15803D]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sim-fuel" className="block font-medium text-[#374B40] mb-1">
                  Yoqilg‘i (L/100km)
                </label>
                <input
                  id="sim-fuel"
                  type="number"
                  step={0.5}
                  min={8}
                  max={40}
                  value={params.fuelConsumptionPer100Km}
                  onChange={(e) =>
                    setParams((p) => ({ ...p, fuelConsumptionPer100Km: Number(e.target.value) }))
                  }
                  className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="sim-diesel" className="block font-medium text-[#374B40] mb-1">
                  Dizel narxi (so‘m/L)
                </label>
                <input
                  id="sim-diesel"
                  type="number"
                  step={200}
                  min={5000}
                  max={25000}
                  value={params.dieselPriceUzsPerLiter}
                  onChange={(e) =>
                    setParams((p) => ({ ...p, dieselPriceUzsPerLiter: Number(e.target.value) }))
                  }
                  className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="sim-co2" className="block font-medium text-[#374B40] mb-1">
                  CO2 omili (kg/L)
                </label>
                <input
                  id="sim-co2"
                  type="number"
                  step={0.02}
                  min={1.5}
                  max={4.0}
                  value={params.co2KgPerLiter}
                  onChange={(e) =>
                    setParams((p) => ({ ...p, co2KgPerLiter: Number(e.target.value) }))
                  }
                  className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="sim-maint" className="block font-medium text-[#374B40] mb-1">
                  Texnik xizmat (so‘m/km)
                </label>
                <input
                  id="sim-maint"
                  type="number"
                  step={100}
                  min={500}
                  max={10000}
                  value={params.maintenancePerKmUzs}
                  onChange={(e) =>
                    setParams((p) => ({ ...p, maintenancePerKmUzs: Number(e.target.value) }))
                  }
                  className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
              </div>
            </div>

            <label className="flex items-start gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={params.includeScheduledHouseholds}
                onChange={(e) =>
                  setParams((p) => ({ ...p, includeScheduledHouseholds: e.target.checked }))
                }
                className="mt-0.5 accent-[#15803D]"
              />
              <span className="text-[#374B40]">
                Rejali xonadon majburiyatlarini ham simulyatsiyaga kiritish
              </span>
            </label>
          </div>
        </section>

        {/* Side-by-side KPI & Table */}
        <div className="lg:col-span-8 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
              <p className="text-[11px] text-[#526B5D]">Tejalgan reyslar (PROGNOZ)</p>
              <p className="font-display text-2xl font-bold text-[#15803D] tabular-nums mt-1">
                {result.deltas.tripsSaved} ta
              </p>
              <p className="text-[11px] text-[#42584C] tabular-nums mt-0.5">
                {result.conventional.tripsCount} → {result.optimized.tripsCount} reys
              </p>
            </div>
            <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
              <p className="text-[11px] text-[#526B5D]">Tejalgan yoqilg‘i (PROGNOZ)</p>
              <p className="font-display text-2xl font-bold text-[#15803D] tabular-nums mt-1">
                {result.deltas.fuelSavedL} L
              </p>
              <p className="text-[11px] text-[#42584C] tabular-nums mt-0.5">
                −{result.deltas.distanceSavedKm} km masofa
              </p>
            </div>
            <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
              <p className="text-[11px] text-[#526B5D]">Operatsion tejam (PROGNOZ)</p>
              <p className="font-display text-xl font-bold text-[#0F1F17] tabular-nums mt-1">
                {formatUzs(result.deltas.operationalSavingsUzs)}
              </p>
              <p className="text-[11px] text-[#42584C] tabular-nums mt-0.5">
                Yoqilg‘i + ish vaqti + ta’mir
              </p>
            </div>
            <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
              <p className="text-[11px] text-[#526B5D]">CO2 kamayishi (PROGNOZ)</p>
              <p className="font-display text-2xl font-bold text-[#15803D] tabular-nums mt-1">
                {result.deltas.co2AvoidedKg} kg
              </p>
              <p className="text-[11px] text-[#42584C] tabular-nums mt-0.5">
                Sig‘im bandligi: +{result.deltas.utilizationGainPercent}%
              </p>
            </div>
          </div>

          <section className="bg-white border border-[#DCE7E0] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E7F0EA] flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#0F1F17]">
                Yonma-yon taqqoslash (10 ta asosiy mezon)
              </h2>
              <span className="text-xs font-medium text-amber-700">
                Manba turi: PROGNOZ (Simulyatsiya)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Ko‘rsatkich</th>
                    <th className="py-2.5 px-4 font-medium text-right">An’anaviy dispetcherlik</th>
                    <th className="py-2.5 px-4 font-medium text-right text-[#14532D]">OlibKet AI optimallashtirilgan</th>
                    <th className="py-2.5 px-4 font-medium text-right">Farq</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7F0EA]">
                  {comparisonRows.map((row) => (
                    <tr key={row.label} className="hover:bg-[#FAFCFB]">
                      <td className="py-2.5 px-4 font-medium text-[#0F1F17]">{row.label}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-[#42584C]">
                        {row.conventional}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right font-semibold text-[#14532D]">
                        {row.optimized}
                      </td>
                      <td
                        className={`py-2.5 px-4 font-mono tabular-nums text-right font-semibold ${
                          row.positive === true
                            ? 'text-emerald-700'
                            : row.positive === false
                              ? 'text-red-700'
                              : 'text-[#526B5D]'
                        }`}
                      >
                        {row.delta}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      {/* Clear separation of all 6 Data Provenance Categories */}
      <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
        <h2 className="font-display text-base font-bold text-[#0F1F17]">
          Ma’lumot aniqligi va manba toifalari (6 ta qat’iy maqom)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-lg bg-[#F7FAF8] border border-[#E7F0EA]">
            <p className="font-semibold text-emerald-800">HAQIQIY / HAYDOVCHI KIRITGAN / TASDIQLANGAN</p>
            <p className="font-mono text-base font-bold text-[#0F1F17] tabular-nums mt-1">
              {formatKg(result.dataProvenance.actualMeasuredWeightKg)} · {result.dataProvenance.actualMeasuredFuelL} L (TAXMINIY yoqilg‘i)
            </p>
            <p className="text-[#526B5D] mt-1">
              Haydovchi kiritgan yig‘imlar aholi yoki mijoz tasdig‘igacha "HAYDOVCHI KIRITGAN", tasdiqdan keyin "TASDIQLANGAN" maqomida ajratiladi. Poligon tarozi chiptalari "HAQIQIY" hisoblanadi.
            </p>
          </div>
          <div className="p-4 rounded-lg bg-amber-50/70 border border-amber-200">
            <p className="font-semibold text-amber-900">TAXMINIY / PROGNOZ (Simulyatsiya)</p>
            <p className="font-mono text-base font-bold text-[#0F1F17] tabular-nums mt-1">
              {formatKg(result.dataProvenance.forecastDemandKg)} · {result.deltas.fuelSavedL} L prognoz tejam
            </p>
            <p className="text-amber-900/80 mt-1">
              Simulyatsiya qilingan yoqilg‘i, masofa va xarajat tejami hech qachon tasdiqlangan real amaliyot natijasi sifatida ko‘rsatilmaydi.
            </p>
          </div>
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <p className="font-semibold text-slate-700">DEMO (Sintetik sinov ma’lumoti)</p>
            <p className="font-mono text-base font-bold text-[#0F1F17] tabular-nums mt-1">
              {formatKg(result.dataProvenance.demoBaselineWeightKg)} · {result.dataProvenance.demoBaselineFuelL} L
            </p>
            <p className="text-slate-600 mt-1">
              Toshkent va Jizzax sinov hududlari uchun boshlang‘ich sintetik demo yozuvlar alohida saqlanadi.
            </p>
          </div>
        </div>
        <p className="text-xs text-[#42584C]">{result.dataProvenance.methodologyNote}</p>
      </section>
    </div>
  );
}

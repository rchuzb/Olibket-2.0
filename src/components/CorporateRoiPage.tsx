import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import type { AppState } from '../shared/types';
import {
  computeCorporateRoi,
  DEFAULT_CORPORATE_ROI_INPUT,
  type CorporateRoiInput,
} from '../shared/finance';
import { formatKg, formatNumber, formatUzs } from '../lib/format';

interface CorporateRoiPageProps {
  state: AppState;
}

export function CorporateRoiPage({ state }: CorporateRoiPageProps) {
  const [input, setInput] = useState<CorporateRoiInput>(DEFAULT_CORPORATE_ROI_INPUT);

  const result = useMemo(() => computeCorporateRoi(input), [input]);

  const setNum = (field: keyof CorporateRoiInput, raw: string) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    setInput((prev) => ({ ...prev, [field]: val }));
  };

  const applyDemoFleetPreset = () => {
    const householdCount = Math.max(100, state.households.length * 10);
    const maishiyTrucks = state.vehicles.filter((v) => v.type === 'Maishiy');
    const avgCap =
      maishiyTrucks.length > 0
        ? Math.round(
            maishiyTrucks.reduce((s, v) => s + v.capacityKg, 0) / maishiyTrucks.length
          )
        : 3200;
    const avgFuel =
      maishiyTrucks.length > 0
        ? Number(
            (
              maishiyTrucks.reduce((s, v) => s + v.fuelConsumptionPer100Km, 0) /
              maishiyTrucks.length
            ).toFixed(1)
          )
        : 18.5;

    setInput((prev) => ({
      ...prev,
      householdsCount: householdCount,
      vehiclesCount: Math.max(2, maishiyTrucks.length),
      vehicleCapacityKg: avgCap,
      fuelConsumptionPer100Km: avgFuel,
      fuelPriceUzsPerLiter: state.emissionsConfig.dieselPriceUzsPerLiter,
    }));
  };

  const maxOpEx = Math.max(
    1,
    result.conventional.monthlyTotalOpExUzs,
    result.optimized.monthlyTotalOpExUzs + result.savings.monthlySubscriptionUzs
  );
  const convBarPct = Math.round((result.conventional.monthlyTotalOpExUzs / maxOpEx) * 100);
  const optBarPct = Math.round((result.optimized.monthlyTotalOpExUzs / maxOpEx) * 100);
  const subBarPct = Math.round((result.savings.monthlySubscriptionUzs / maxOpEx) * 100);

  const maxFuel = Math.max(1, result.conventional.monthlyFuelL, result.optimized.monthlyFuelL);
  const convFuelPct = Math.round((result.conventional.monthlyFuelL / maxFuel) * 100);
  const optFuelPct = Math.round((result.optimized.monthlyFuelL / maxFuel) * 100);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            B2B korxona moliyaviy modeli · TAXMINIY / PROGNOZ kalkulyatori
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            Korxona uchun iqtisodiy samaradorlik
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            Sanitar tozalash korxonasining amaldagi xarajatlari asosida OlibKet joriy etilgandagi taxminiy oylik/yillik tejamkorlik va ROI ko‘rsatkichlarini hisoblang.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <button
            type="button"
            onClick={applyDemoFleetPreset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#14532D] bg-[#ECFDF3] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg cursor-pointer"
          >
            <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Joriy pilot avtoparkdan olish</span>
          </button>
          <button
            type="button"
            onClick={() => setInput(DEFAULT_CORPORATE_ROI_INPUT)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#374B40] bg-white hover:bg-[#F7FAF8] border border-[#DCE7E0] rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Standart qiymatlar</span>
          </button>
        </div>
      </div>

      {/* Explicit Estimate Disclaimer */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="text-xs text-amber-950 space-y-1">
          <p className="font-semibold">
            Ma’lumot maqomi: TAXMINIY HISOB (PROGNOZ) — Tasdiqlangan real pilot ko‘rsatkichi emas
          </p>
          <p>{result.disclaimerUz}</p>
        </div>
      </div>

      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#526B5D]">
            Oylik operatsion tejam (TAXMINIY)
          </p>
          <p className="font-display text-2xl font-bold text-[#15803D] tabular-nums mt-1">
            {formatUzs(result.savings.monthlyOperationalSavingsUzs)}
          </p>
          <p className="text-[11px] text-[#42584C] tabular-nums mt-1">
            Shundan yoqilg‘i: {formatUzs(result.savings.monthlyFuelSavingsUzs)} ({result.savings.monthlyFuelSavedL} L)
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#526B5D]">
            OlibKet oylik SaaS obunasi (Gipoteza)
          </p>
          <p className="font-display text-2xl font-bold text-[#0F1F17] tabular-nums mt-1">
            {formatUzs(result.savings.monthlySubscriptionUzs)}
          </p>
          <p className="text-[11px] text-[#42584C] tabular-nums mt-1">
            {formatNumber(result.input.householdsCount)} xonadon × {formatUzs(result.input.monthlySaasPerHouseholdUzs)}
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#526B5D]">
            Sof oylik iqtisodiy foyda (TAXMINIY)
          </p>
          <p
            className={`font-display text-2xl font-bold tabular-nums mt-1 ${
              result.savings.monthlyNetSavingsUzs >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {result.savings.monthlyNetSavingsUzs >= 0 ? '+' : '−'}
            {formatUzs(Math.abs(result.savings.monthlyNetSavingsUzs))}
          </p>
          <p className="text-[11px] text-[#42584C] tabular-nums mt-1">
            Yillik sof foyda: {formatUzs(result.savings.annualNetSavingsUzs)}
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#526B5D]">
            Kutilayotgan ROI va o‘zini oqlash
          </p>
          <p
            className={`font-display text-2xl font-bold tabular-nums mt-1 ${
              result.savings.roiPercent >= 0 ? 'text-[#15803D]' : 'text-red-700'
            }`}
          >
            {result.savings.roiPercent}%
          </p>
          <p className="text-[11px] text-[#42584C] tabular-nums mt-1">
            {result.savings.paybackMonths !== null
              ? `Joriy etish xarajati ~${result.savings.paybackMonths} oyda qoplanadi`
              : 'Hozirgi farazlarda sof foyda manfiy'}
          </p>
        </div>
      </div>

      {/* Main Grid: 10 Inputs + Visual Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: 10 Company Inputs + Configurable Assumptions */}
        <section className="lg:col-span-5 bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F1F17]">
              Korxona parametrlari (10 ta asosiy ko‘rsatkich)
            </h2>
            <p className="text-xs text-[#526B5D] mt-0.5">
              Barcha maydonlar o‘zgartirilganda hisob-kitob darhol qayta yangilanadi.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label htmlFor="roi-hh" className="block font-medium text-[#374B40] mb-1">
                1. Xizmat ko‘rsatiladigan xonadonlar
              </label>
              <input
                id="roi-hh"
                type="number"
                min={100}
                max={1000000}
                step={500}
                value={input.householdsCount}
                onChange={(e) => setNum('householdsCount', e.target.value)}
                className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="roi-veh" className="block font-medium text-[#374B40] mb-1">
                2. Chiqindi mashinalari soni
              </label>
              <input
                id="roi-veh"
                type="number"
                min={1}
                max={500}
                value={input.vehiclesCount}
                onChange={(e) => setNum('vehiclesCount', e.target.value)}
                className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="roi-cap" className="block font-medium text-[#374B40] mb-1">
                3. Mashina yuk sig‘imi (kg)
              </label>
              <input
                id="roi-cap"
                type="number"
                min={1000}
                max={20000}
                step={100}
                value={input.vehicleCapacityKg}
                onChange={(e) => setNum('vehicleCapacityKg', e.target.value)}
                className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="roi-trips" className="block font-medium text-[#374B40] mb-1">
                4. Kunlik o‘rtacha reys / mashina
              </label>
              <input
                id="roi-trips"
                type="number"
                min={0.5}
                max={10}
                step={0.1}
                value={input.avgDailyTripsPerVehicle}
                onChange={(e) => setNum('avgDailyTripsPerVehicle', e.target.value)}
                className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="roi-dist" className="block font-medium text-[#374B40] mb-1">
                5. O‘rtacha reys masofasi (km)
              </label>
              <input
                id="roi-dist"
                type="number"
                min={2}
                max={200}
                step={1}
                value={input.avgRouteDistanceKm}
                onChange={(e) => setNum('avgRouteDistanceKm', e.target.value)}
                className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="roi-fuel" className="block font-medium text-[#374B40] mb-1">
                6. Yoqilg‘i sarfi (L / 100 km)
              </label>
              <input
                id="roi-fuel"
                type="number"
                min={8}
                max={50}
                step={0.5}
                value={input.fuelConsumptionPer100Km}
                onChange={(e) => setNum('fuelConsumptionPer100Km', e.target.value)}
                className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="roi-price" className="block font-medium text-[#374B40] mb-1">
                7. Yoqilg‘i narxi (so‘m / L)
              </label>
              <input
                id="roi-price"
                type="number"
                min={5000}
                max={35000}
                step={200}
                value={input.fuelPriceUzsPerLiter}
                onChange={(e) => setNum('fuelPriceUzsPerLiter', e.target.value)}
                className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="roi-salary" className="block font-medium text-[#374B40] mb-1">
                8. Haydovchilar oylik maoshi (so‘m)
              </label>
              <input
                id="roi-salary"
                type="number"
                min={0}
                step={1000000}
                value={input.monthlyDriverSalariesUzs}
                onChange={(e) => setNum('monthlyDriverSalariesUzs', e.target.value)}
                className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="roi-maint" className="block font-medium text-[#374B40] mb-1">
                9. Oylik texnik ta’mir (so‘m)
              </label>
              <input
                id="roi-maint"
                type="number"
                min={0}
                step={500000}
                value={input.monthlyMaintenanceUzs}
                onChange={(e) => setNum('monthlyMaintenanceUzs', e.target.value)}
                className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="roi-other" className="block font-medium text-[#374B40] mb-1">
                10. Boshqa oylik xarajatlar (so‘m)
              </label>
              <input
                id="roi-other"
                type="number"
                min={0}
                step={500000}
                value={input.monthlyOtherOpExUzs}
                onChange={(e) => setNum('monthlyOtherOpExUzs', e.target.value)}
                className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
              />
            </div>
          </div>

          {/* Transparent Editable Assumptions */}
          <div className="pt-4 border-t border-[#E7F0EA] space-y-3 text-xs">
            <p className="font-semibold text-[#0F1F17]">
              Tahrirlanuvchi model farazlari (yashirin koeffitsiyentlarsiz)
            </p>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="roi-trip-red" className="text-[#374B40]">
                  Ortiqcha/bo‘sh reyslar qisqarishi
                </label>
                <span className="font-mono font-bold text-[#14532D]">
                  {input.assumedTripReductionPercent}%
                </span>
              </div>
              <input
                id="roi-trip-red"
                type="range"
                min={0}
                max={35}
                step={1}
                value={input.assumedTripReductionPercent}
                onChange={(e) => setNum('assumedTripReductionPercent', e.target.value)}
                className="w-full accent-[#15803D]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="roi-dist-red" className="text-[#374B40]">
                  Marshrut masofasi optimallashuvi
                </label>
                <span className="font-mono font-bold text-[#14532D]">
                  {input.assumedDistanceOptimizationPercent}%
                </span>
              </div>
              <input
                id="roi-dist-red"
                type="range"
                min={0}
                max={30}
                step={1}
                value={input.assumedDistanceOptimizationPercent}
                onChange={(e) => setNum('assumedDistanceOptimizationPercent', e.target.value)}
                className="w-full accent-[#15803D]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="roi-days" className="block text-[#374B40] mb-1">
                  Oylik ish kunlari
                </label>
                <input
                  id="roi-days"
                  type="number"
                  min={15}
                  max={31}
                  value={input.workingDaysPerMonth}
                  onChange={(e) => setNum('workingDaysPerMonth', e.target.value)}
                  className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="roi-sub" className="block text-[#374B40] mb-1">
                  SaaS obuna (so‘m/xonadon)
                </label>
                <input
                  id="roi-sub"
                  type="number"
                  min={0}
                  max={10000}
                  step={100}
                  value={input.monthlySaasPerHouseholdUzs}
                  onChange={(e) => setNum('monthlySaasPerHouseholdUzs', e.target.value)}
                  className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Right: Charts + Comparison Table */}
        <div className="lg:col-span-7 space-y-5">
          {/* Interactive Visual Comparison Bars */}
          <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-[#0F1F17]">
                  Oylik xarajat va yoqilg‘i vizual taqqoslashi
                </h2>
              </div>
              <span className="text-[11px] font-semibold text-amber-700">TAXMINIY</span>
            </div>

            {/* OpEx Comparison */}
            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="font-medium text-[#374B40]">
                    An’anaviy operatsion xarajat (OlibKetsiz)
                  </span>
                  <span className="font-mono font-bold text-[#0F1F17] tabular-nums">
                    {formatUzs(result.conventional.monthlyTotalOpExUzs)}
                  </span>
                </div>
                <div className="h-5 bg-[#F1F5F2] rounded-lg overflow-hidden">
                  <div
                    className="h-full bg-slate-500 rounded-lg transition-all duration-300"
                    style={{ width: `${convBarPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="font-medium text-[#14532D]">
                    OlibKet bilan (Operatsion xarajat + SaaS obuna)
                  </span>
                  <span className="font-mono font-bold text-[#14532D] tabular-nums">
                    {formatUzs(
                      result.optimized.monthlyTotalOpExUzs + result.savings.monthlySubscriptionUzs
                    )}
                  </span>
                </div>
                <div className="h-5 bg-[#F1F5F2] rounded-lg overflow-hidden flex">
                  <div
                    className="h-full bg-[#15803D] transition-all duration-300"
                    style={{ width: `${optBarPct}%` }}
                    title={`Operatsion xarajat: ${formatUzs(result.optimized.monthlyTotalOpExUzs)}`}
                  />
                  <div
                    className="h-full bg-emerald-300 transition-all duration-300"
                    style={{ width: `${subBarPct}%` }}
                    title={`OlibKet SaaS obuna: ${formatUzs(result.savings.monthlySubscriptionUzs)}`}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4 mt-1.5 text-[11px] text-[#526B5D]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#15803D]" />
                    Optimallashgan OpEx: {formatUzs(result.optimized.monthlyTotalOpExUzs)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-300" />
                    OlibKet SaaS: {formatUzs(result.savings.monthlySubscriptionUzs)}
                  </span>
                </div>
              </div>
            </div>

            {/* Fuel Comparison */}
            <div className="pt-4 border-t border-[#E7F0EA] space-y-2.5 text-xs">
              <p className="font-semibold text-[#0F1F17]">Oylik dizel yoqilg‘isi sarfi (litr)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-[#F7FAF8] border border-[#E7F0EA]">
                  <div className="flex justify-between mb-1.5">
                    <span className="text-[#42584C]">An’anaviy</span>
                    <span className="font-mono font-bold text-[#0F1F17]">
                      {formatNumber(result.conventional.monthlyFuelL)} L
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-500 rounded-full"
                      style={{ width: `${convFuelPct}%` }}
                    />
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#ECFDF3] border border-[#BBF7D0]">
                  <div className="flex justify-between mb-1.5">
                    <span className="text-[#14532D] font-medium">OlibKet optimallashgan</span>
                    <span className="font-mono font-bold text-[#14532D]">
                      {formatNumber(result.optimized.monthlyFuelL)} L
                    </span>
                  </div>
                  <div className="h-2.5 bg-emerald-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#15803D] rounded-full"
                      style={{ width: `${optFuelPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Detailed Financial Table */}
          <section className="bg-white border border-[#DCE7E0] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E7F0EA] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-[#0F1F17]">
                  An’anaviy va OlibKet ko‘rsatkichlari jadvali
                </h2>
              </div>
              <span className="text-[11px] text-[#526B5D]">
                Sig‘im: {formatKg(result.input.vehicleCapacityKg)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7FAF8] text-[#526B5D] border-b border-[#E7F0EA]">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Ko‘rsatkich</th>
                    <th className="py-2.5 px-4 font-medium text-right">An’anaviy</th>
                    <th className="py-2.5 px-4 font-medium text-right text-[#14532D]">OlibKet</th>
                    <th className="py-2.5 px-4 font-medium text-right">Tejam / Farq</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7F0EA]">
                  <tr>
                    <td className="py-2.5 px-4 font-medium text-[#0F1F17]">Oylik reyslar soni</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatNumber(result.conventional.monthlyTrips)} ta
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#14532D]">
                      {formatNumber(result.optimized.monthlyTrips)} ta
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      −{formatNumber(result.savings.monthlyTripsSaved)} ta
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium text-[#0F1F17]">Oylik jami masofa</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatNumber(result.conventional.monthlyDistanceKm)} km
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#14532D]">
                      {formatNumber(result.optimized.monthlyDistanceKm)} km
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      −{formatNumber(result.savings.monthlyDistanceSavedKm)} km
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium text-[#0F1F17]">Oylik yoqilg‘i xarajati</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatUzs(result.conventional.monthlyFuelCostUzs)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#14532D]">
                      {formatUzs(result.optimized.monthlyFuelCostUzs)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      −{formatUzs(result.savings.monthlyFuelSavingsUzs)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium text-[#0F1F17]">
                      Texnika sig‘imidan foydalanish
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {result.conventional.vehicleUtilizationPercent}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#14532D]">
                      {result.optimized.vehicleUtilizationPercent}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      +
                      {(
                        result.optimized.vehicleUtilizationPercent -
                        result.conventional.vehicleUtilizationPercent
                      ).toFixed(1)}
                      %
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-medium text-[#0F1F17]">
                      Yillik yalpi operatsion tejam
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#526B5D]">—</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#526B5D]">
                      Obuna: {formatUzs(result.savings.annualSubscriptionUzs)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatUzs(result.savings.annualGrossSavingsUzs)}
                    </td>
                  </tr>
                  <tr className="bg-[#ECFDF3]/60">
                    <td className="py-3 px-4 font-bold text-[#0F1F17]">
                      Yillik SOF iqtisodiy foyda (obunadan keyin)
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#526B5D]">
                      Teng qamrov ({result.optimized.serviceCoveragePercent}%)
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#14532D]">
                      ROI: {result.savings.roiPercent}%
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-bold ${
                        result.savings.annualNetSavingsUzs >= 0
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }`}
                    >
                      {result.savings.annualNetSavingsUzs >= 0 ? '+' : '−'}
                      {formatUzs(Math.abs(result.savings.annualNetSavingsUzs))}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

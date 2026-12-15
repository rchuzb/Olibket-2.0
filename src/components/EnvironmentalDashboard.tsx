import { useMemo, useState } from 'react';
import { CheckCircle2, Info, Leaf, Save } from 'lucide-react';
import type { AppState } from '../shared/types';
import { computeEnvironmentalImpact } from '../shared/environment';
import { api, type StateEnvelope } from '../lib/api';
import { formatKg } from '../lib/format';

interface EnvironmentalDashboardProps {
  state: AppState;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
}

export function EnvironmentalDashboard({
  state,
  onSync,
  onError,
}: EnvironmentalDashboardProps) {
  const [co2Factor, setCo2Factor] = useState<number>(
    state.emissionsConfig.dieselKgCo2PerLiter
  );
  const [dieselPrice, setDieselPrice] = useState<number>(
    state.emissionsConfig.dieselPriceUzsPerLiter
  );
  const [saving, setSaving] = useState(false);

  // Preview live changes immediately while typing
  const previewState = useMemo<AppState>(
    () => ({
      ...state,
      emissionsConfig: {
        ...state.emissionsConfig,
        dieselKgCo2PerLiter: co2Factor,
        dieselPriceUzsPerLiter: dieselPrice,
      },
    }),
    [state, co2Factor, dieselPrice]
  );

  const env = useMemo(() => computeEnvironmentalImpact(previewState), [previewState]);

  const handleSaveFactors = async () => {
    setSaving(true);
    try {
      const next = await api.updateEmissionsConfig({
        dieselKgCo2PerLiter: co2Factor,
        dieselPriceUzsPerLiter: dieselPrice,
      });
      onSync(next, `Ekologik emissiya omili (${co2Factor} kg CO2/L) saqlandi.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Saqlashda xatolik');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            Hujjatlashtirilgan emissiya omillari · Shaffof ekologik hisobot
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            Ekologik ta’sir paneli
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            Tejalgan dizel yoqilg‘isi, oldi olingan CO2 chiqindisi, yig‘ilgan chiqindi hajmi va qisqartirilishi mumkin bo‘lgan ortiqcha reyslar.
          </p>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#526B5D]">
            <span>Oldi olinadigan CO2 (Kunlik prognoz)</span>
            <Leaf className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
          </div>
          <p className="font-display text-3xl font-bold text-[#15803D] tabular-nums mt-1">
            {env.projectedDailyCo2AvoidedKg} kg
          </p>
          <p className="text-xs text-[#42584C] tabular-nums mt-1.5">
            Oyiga taxminan: <strong>{env.projectedMonthlyCo2AvoidedKg} kg CO2</strong> (26 ish kuni) · Taxminiy
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs text-[#526B5D]">Tejaladigan yoqilg‘i (Kunlik / Tarixiy)</p>
          <p className="font-display text-3xl font-bold text-[#0F1F17] tabular-nums mt-1">
            {env.projectedDailyFuelSavedL} L / kun
          </p>
          <p className="text-xs text-[#42584C] tabular-nums mt-1.5">
            Bajarilgan reyslarda taxminiy tejam: <strong>{env.estimatedFuelSavedActualL} L</strong> ({env.estimatedCo2AvoidedActualKg} kg CO2)
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs text-[#526B5D]">Oldini olish mumkin bo‘lgan reyslar</p>
          <p className="font-display text-3xl font-bold text-[#0F1F17] tabular-nums mt-1">
            {env.potentiallyAvoidableTripsPerDay} ta / kun
          </p>
          <p className="text-xs text-[#42584C] tabular-nums mt-1.5">
            Xizmat qamrovi: <strong>{env.serviceCoveragePercent}%</strong> (teng qamrovda)
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs text-[#526B5D]">Yig‘ilgan chiqindi (Haqiqiy o‘lchov)</p>
          <p className="font-display text-2xl font-bold text-[#14532D] tabular-nums mt-1">
            {formatKg(env.wasteCollectedActualKg)}
          </p>
          <p className="text-xs text-[#42584C] tabular-nums mt-1.5">
            Tarixiy DEMO baza: {formatKg(env.wasteCollectedDemoKg)}
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs text-[#526B5D]">Maxsus chiqindi yig‘im hajmi</p>
          <p className="font-display text-2xl font-bold text-[#0F1F17] tabular-nums mt-1">
            {formatKg(env.specialWasteActualKg)}
          </p>
          <p className="text-xs text-[#42584C] tabular-nums mt-1.5">
            Yakunlangan: {env.specialWasteOrdersCompleted} ta · Mijoz tasdiqlagan: {env.specialWasteOrdersConfirmed} ta
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs text-[#526B5D]">Haqiqiy reyslar emissiyasi</p>
          <p className="font-display text-2xl font-bold text-[#0F1F17] tabular-nums mt-1">
            {env.actualCo2EmittedKg} kg CO2
          </p>
          <p className="text-xs text-[#42584C] tabular-nums mt-1.5">
            Haqiqiy yoqilg‘i sarfi: {env.actualFuelConsumedL} L · DEMO: {env.demoFuelConsumedL} L
          </p>
        </div>
      </div>

      {/* Configurable Documented Emissions Factors */}
      <section className="bg-white border border-[#DCE7E0] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F1F17]">
              Hujjatlashtirilgan va sozlanadigan emissiya omillari
            </h2>
            <p className="text-xs text-[#526B5D] mt-0.5">{env.emissionsConfig.factorReference}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleSaveFactors()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{saving ? 'Saqlanmoqda...' : 'Omillarni saqlash'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl text-xs">
          <div>
            <label htmlFor="env-co2" className="block font-medium text-[#374B40] mb-1">
              Dizel CO2 emissiya omili (kg CO2 / litr)
            </label>
            <input
              id="env-co2"
              type="number"
              step={0.02}
              min={1.5}
              max={4.0}
              value={co2Factor}
              onChange={(e) => setCo2Factor(Number(e.target.value))}
              className="w-full h-10 px-3 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="env-price" className="block font-medium text-[#374B40] mb-1">
              Dizel yonilg‘isi narxi (so‘m / litr)
            </label>
            <input
              id="env-price"
              type="number"
              step={200}
              min={5000}
              max={30000}
              value={dieselPrice}
              onChange={(e) => setDieselPrice(Number(e.target.value))}
              className="w-full h-10 px-3 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
            />
          </div>
        </div>
      </section>

      {/* Measured vs Estimated Transparency */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#14532D]">
            <CheckCircle2 className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
            <h2>Haqiqiy o‘lchangan ko‘rsatkichlar (HAQIQIY)</h2>
          </div>
          <ul className="space-y-2 text-xs text-[#374B40]">
            {env.measuredItems.map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                • {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <Info className="w-4 h-4 text-amber-700" aria-hidden="true" />
            <h2>Modellashtirilgan va taxminiy baholar (TAXMINIY / PROGNOZ)</h2>
          </div>
          <ul className="space-y-2 text-xs text-[#374B40]">
            {env.estimatedItems.map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                • {item}
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Strict Non-Claims Transparency Notice */}
      <div className="p-4 rounded-xl bg-[#F7FAF8] border border-[#C9DDD0] text-xs text-[#374B40] leading-relaxed">
        <strong>Metodologik cheklov:</strong> {env.nonClaimsDisclosure}
      </div>
    </div>
  );
}

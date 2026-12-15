import { useMemo, useState } from 'react';
import { Activity, AlertCircle, Save } from 'lucide-react';
import type { AppState } from '../shared/types';
import { computeWasteForecasts } from '../shared/forecast';
import { api, type StateEnvelope } from '../lib/api';
import { formatKg } from '../lib/format';

interface ForecastPageProps {
  state: AppState;
  onSync: (env: StateEnvelope, message?: string) => void;
  onError: (msg: string) => void;
}

export function ForecastPage({ state, onSync, onError }: ForecastPageProps) {
  const [baselineRate, setBaselineRate] = useState<number>(
    state.emissionsConfig.baselineKgPerResidentPerDay
  );
  const [thresholdPct, setThresholdPct] = useState<number>(70);
  const [saving, setSaving] = useState(false);

  const forecast = useMemo(
    () =>
      computeWasteForecasts(state, {
        baselineKgPerResidentPerDay: baselineRate,
        serviceThresholdPercent: thresholdPct,
      }),
    [state, baselineRate, thresholdPct]
  );

  const handleSaveBaseline = async () => {
    setSaving(true);
    try {
      const env = await api.updateEmissionsConfig({
        baselineKgPerResidentPerDay: baselineRate,
      });
      onSync(env, `Prognoz me’yori (${baselineRate} kg/kishi/kun) sessiyada saqlandi.`);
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
            Prognoz intellekti · 24 / 48 / 72 soatlik to‘planish modeli
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            Chiqindi to‘planish prognozi
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            Tarixiy yig‘imlar, xonadon va aholi soni, oxirgi yig‘imdan o‘tgan vaqt hamda tasdiqlangan vaznlar asosida xizmat zaruratini oldindan aniqlaydi.
          </p>
        </div>
      </div>

      {/* Top Forecast KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs text-[#526B5D]">Keyingi 24 soatda xizmat zarur</p>
          <p className="font-display text-3xl font-bold text-red-700 tabular-nums mt-1">
            {forecast.streetsDue24h} / {forecast.streets.length} ko‘cha
          </p>
          <p className="text-xs text-[#42584C] tabular-nums mt-1">
            24 soatlik prognoz: {formatKg(forecast.totalProjected24hKg)}
          </p>
        </div>
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs text-[#526B5D]">48 soat ichida xizmat zarur</p>
          <p className="font-display text-3xl font-bold text-amber-700 tabular-nums mt-1">
            {forecast.streetsDue48h} / {forecast.streets.length} ko‘cha
          </p>
          <p className="text-xs text-[#42584C] mt-1">Rejalashtirishga tayyorlash oralig‘i</p>
        </div>
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <p className="text-xs text-[#526B5D]">72 soatlik jami prognoz</p>
          <p className="font-display text-3xl font-bold text-[#0F1F17] tabular-nums mt-1">
            {formatKg(forecast.totalProjected72hKg)}
          </p>
          <p className="text-xs text-[#42584C] mt-1">
            {forecast.streetsDue72h} ta ko‘chada yig‘im kutilmoqda
          </p>
        </div>
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#526B5D]">
            <span>Ma’lumot sifati</span>
            <Activity className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
          </div>
          <p className="font-display text-xl font-bold text-[#14532D] mt-1">
            {forecast.overallDataQuality === 'Yuqori'
              ? 'Yuqori'
              : forecast.overallDataQuality === 'Orta'
                ? 'O‘rta (Gibrid)'
                : 'Boshlang‘ich taxminiy'}
          </p>
          <p className="text-[11px] text-[#42584C] mt-1 leading-snug">
            {forecast.overallDataQualityNoteUz}
          </p>
        </div>
      </div>

      {/* Configurable Estimation Controls */}
      <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
          <div>
            <label htmlFor="fc-rate" className="block text-xs font-medium text-[#374B40] mb-1">
              Sozlanadigan me’yor (tarixiy o‘lchov kam bo‘lganda):{' '}
              <strong className="font-mono text-[#14532D]">{baselineRate} kg / kishi / kun</strong>
            </label>
            <input
              id="fc-rate"
              type="range"
              min={0.4}
              max={1.8}
              step={0.05}
              value={baselineRate}
              onChange={(e) => setBaselineRate(Number(e.target.value))}
              className="w-full accent-[#15803D]"
            />
          </div>
          <div>
            <label htmlFor="fc-thresh" className="block text-xs font-medium text-[#374B40] mb-1">
              Xizmat chaqiruvi chegarasi (3 200 kg sig‘imdan):{' '}
              <strong className="font-mono text-[#14532D]">{thresholdPct}%</strong>
            </label>
            <input
              id="fc-thresh"
              type="range"
              min={45}
              max={95}
              step={5}
              value={thresholdPct}
              onChange={(e) => setThresholdPct(Number(e.target.value))}
              className="w-full accent-[#15803D]"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleSaveBaseline()}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{saving ? 'Saqlanmoqda...' : 'Me’yorni saqlash'}</span>
        </button>
      </section>

      {/* Street-by-Street 24h / 48h / 72h Forecast Cards */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold text-[#0F1F17]">
          Ko‘chalar bo‘yicha 24 / 48 / 72 soatlik prognoz va noaniqlik
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {forecast.streets.map((st) => {
            const urgentTone =
              st.recommendedWindow === '24 soat ichida'
                ? 'text-red-700 font-semibold'
                : st.recommendedWindow === '48 soat ichida'
                  ? 'text-amber-700 font-semibold'
                  : 'text-emerald-700 font-semibold';

            return (
              <article
                key={st.streetId}
                className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-[#526B5D]">
                      {st.mahallaName} · {st.householdCount} xonadon · {st.residentCount} nafar aholi
                    </p>
                    <h3 className="font-display text-lg font-bold text-[#0F1F17]">
                      {st.streetName}
                    </h3>
                  </div>
                  <div className="text-right">
                    <p className={`text-xs ${urgentTone}`}>{st.recommendedWindow}</p>
                    <p className="text-[11px] font-mono text-[#526B5D] tabular-nums">
                      Noaniqlik: ±{st.uncertaintyPercent}%
                    </p>
                  </div>
                </div>

                {/* 24h / 48h / 72h Projection Columns */}
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: '+24 soat', kg: st.projected24hKg, due: st.needsServiceIn24h },
                    { label: '+48 soat', kg: st.projected48hKg, due: st.needsServiceIn48h || st.needsServiceIn24h },
                    { label: '+72 soat', kg: st.projected72hKg, due: st.needsServiceIn72h || st.needsServiceIn48h || st.needsServiceIn24h },
                  ].map((win) => (
                    <div
                      key={win.label}
                      className={`p-3 rounded-lg border ${
                        win.due
                          ? 'bg-amber-50/70 border-amber-200'
                          : 'bg-[#F7FAF8] border-[#E7F0EA]'
                      }`}
                    >
                      <p className="text-[11px] text-[#526B5D]">{win.label}</p>
                      <p className="font-mono font-bold text-sm text-[#0F1F17] tabular-nums mt-0.5">
                        {formatKg(win.kg)}
                      </p>
                      <p className="text-[10px] text-[#42584C] tabular-nums">
                        ±{Math.round((win.kg * st.uncertaintyPercent) / 100)} kg
                      </p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-[#42584C] pt-1 border-t border-[#E7F0EA]">
                  <div>
                    Oxirgi yig‘imdan: <strong className="font-mono">{st.avgHoursSinceLastCollection} soat</strong>
                  </div>
                  <div>
                    Kunlik o‘sish: <strong className="font-mono">+{formatKg(st.dailyAccumulationRateKg)}</strong>
                  </div>
                  <div>
                    Davriylik: <strong className="font-mono">{st.collectionFrequencyPerWeek}×/hafta</strong>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-[#F7FAF8] border border-[#E7F0EA] text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-[#14532D]">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Ma’lumot sifati: {st.dataQualityLabelUz}</span>
                  </div>
                  <p className="text-[#42584C]">{st.basisNoteUz}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

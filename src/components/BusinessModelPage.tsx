import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Coins,
  RotateCcw,
  Scale,
  TrendingUp,
} from 'lucide-react';
import {
  computeBusinessModel,
  DEFAULT_BUSINESS_MODEL_INPUT,
  type BusinessModelInput,
} from '../shared/finance';
import { formatNumber, formatUzs } from '../lib/format';

export function BusinessModelPage() {
  const [input, setInput] = useState<BusinessModelInput>(DEFAULT_BUSINESS_MODEL_INPUT);
  const result = useMemo(() => computeBusinessModel(input), [input]);

  const setNum = (field: keyof BusinessModelInput, raw: string) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    setInput((prev) => ({ ...prev, [field]: val }));
  };

  // SVG 12-month growth chart scaling
  const chartW = 620;
  const chartH = 220;
  const padL = 56;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const maxMrr = Math.max(
    1,
    ...result.growthScenarios12m.map((p) => p.acceleratedMrrUzs)
  );

  const toX = (idx: number) =>
    padL + (idx / Math.max(1, result.growthScenarios12m.length - 1)) * (chartW - padL - padR);
  const toY = (val: number) =>
    chartH - padB - (val / maxMrr) * (chartH - padT - padB);

  const buildPath = (picker: (p: (typeof result.growthScenarios12m)[number]) => number) =>
    result.growthScenarios12m
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(idx).toFixed(1)} ${toY(picker(p)).toFixed(1)}`)
      .join(' ');

  const lastMonth = result.growthScenarios12m[result.growthScenarios12m.length - 1];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#DCE7E0]">
        <div>
          <p className="text-xs font-medium text-[#15803D] mb-1">
            Barqaror B2B SaaS iqtisodiyoti · PROGNOZ va tahrirlanuvchi gipoteza
          </p>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
            Biznes modeli
          </h1>
          <p className="text-sm text-[#42584C] mt-1">
            Chiqindi tashish korxonalari dasturiy platforma (B2B SaaS) uchun obuna to‘laydi, aholi uchun esa OlibKet ilovasi to‘liq bepul (0 so‘m) ishlaydi.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setInput(DEFAULT_BUSINESS_MODEL_INPUT)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#374B40] bg-white hover:bg-[#F7FAF8] border border-[#DCE7E0] rounded-lg cursor-pointer self-start lg:self-auto"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Standart gipotezaga tiklash</span>
        </button>
      </div>

      {/* Two Fundamental Transparency Cards: Pricing Hypothesis + Tariff Separation */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[#ECFDF3] border border-[#BBF7D0] rounded-xl p-4 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs text-[#14532D] space-y-1">
            <p className="font-bold">Aholi uchun 0 so‘m · B2B SaaS narx gipotezasi</p>
            <p>{result.pricingHypothesisNoteUz}</p>
          </div>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
          <Scale className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs text-amber-950 space-y-1">
            <p className="font-bold">Rasmiy sanitar tozalash tariflaridan qat’iy ajratish</p>
            <p>{result.tariffSeparationNoteUz}</p>
          </div>
        </div>
      </div>

      {/* Top Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#526B5D]">Oylik takroriy daromad (MRR · PROGNOZ)</p>
          <p className="font-display text-2xl font-bold text-[#15803D] tabular-nums mt-1">
            {formatUzs(result.mrrUzs)}
          </p>
          <p className="text-[11px] text-[#42584C] tabular-nums mt-1">
            Yillik (ARR): {formatUzs(result.arrUzs)}
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#526B5D]">Yalpi foyda va marja</p>
          <p className="font-display text-2xl font-bold text-[#0F1F17] tabular-nums mt-1">
            {formatUzs(result.grossProfitUzs)}
          </p>
          <p className="text-[11px] text-[#42584C] tabular-nums mt-1">
            Yalpi marja: {result.grossMarginPercent}% · Birlik foyda: {formatUzs(result.unitContributionMarginUzs)}
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#526B5D]">Sof operatsion foyda (oylik)</p>
          <p
            className={`font-display text-2xl font-bold tabular-nums mt-1 ${
              result.netOperatingProfitUzs >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {result.netOperatingProfitUzs >= 0 ? '+' : '−'}
            {formatUzs(Math.abs(result.netOperatingProfitUzs))}
          </p>
          <p className="text-[11px] text-[#42584C] tabular-nums mt-1">
            Sof marja: {result.netMarginPercent}% · OpEx: {formatUzs(result.totalOpExUzs)}
          </p>
        </div>

        <div className="bg-white border border-[#DCE7E0] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#526B5D]">Zararsizlik nuqtasi va mijoz ROI</p>
          <p className="font-display text-2xl font-bold text-[#0F1F17] tabular-nums mt-1">
            {result.breakEvenHouseholds !== null
              ? `${formatNumber(result.breakEvenHouseholds)} xonadon`
              : 'Erisib bo‘lmaydi'}
          </p>
          <p className="text-[11px] text-[#15803D] font-semibold tabular-nums mt-1">
            Korxona (mijoz) ROI: {result.customerRoiPercent}%
          </p>
        </div>
      </div>

      {/* Interactive Controls + 12-Month Growth Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[#0F1F17]">
              Tahrirlanuvchi SaaS parametrlari
            </h2>
          </div>

          <div className="space-y-3.5 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="bm-hh" className="font-medium text-[#374B40]">
                  Obuna qamrovidagi xonadonlar soni
                </label>
                <span className="font-mono font-bold text-[#14532D] tabular-nums">
                  {formatNumber(input.subscribedHouseholds)} ta
                </span>
              </div>
              <input
                id="bm-hh"
                type="range"
                min={5000}
                max={300000}
                step={5000}
                value={input.subscribedHouseholds}
                onChange={(e) => setNum('subscribedHouseholds', e.target.value)}
                className="w-full accent-[#15803D]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="bm-price" className="block font-medium text-[#374B40] mb-1">
                  Obuna narx gipotezasi (so‘m/xonadon/oy)
                </label>
                <input
                  id="bm-price"
                  type="number"
                  min={0}
                  max={10000}
                  step={100}
                  value={input.monthlyPricePerHouseholdUzs}
                  onChange={(e) => setNum('monthlyPricePerHouseholdUzs', e.target.value)}
                  className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
                <p className="text-[10px] text-[#526B5D] mt-1">
                  Standart gipoteza: 1 000 so‘m (tahrirlanadi)
                </p>
              </div>

              <div>
                <label htmlFor="bm-var" className="block font-medium text-[#374B40] mb-1">
                  O‘zgaruvchan tannarx (so‘m/xonadon)
                </label>
                <input
                  id="bm-var"
                  type="number"
                  min={0}
                  max={5000}
                  step={20}
                  value={input.variableCostPerHouseholdUzs}
                  onChange={(e) => setNum('variableCostPerHouseholdUzs', e.target.value)}
                  className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
                <p className="text-[10px] text-[#526B5D] mt-1">
                  AI API, bulut, bildirishnoma xarajati
                </p>
              </div>

              <div>
                <label htmlFor="bm-fixed" className="block font-medium text-[#374B40] mb-1">
                  Doimiy oylik OpEx (so‘m)
                </label>
                <input
                  id="bm-fixed"
                  type="number"
                  min={0}
                  step={1000000}
                  value={input.fixedMonthlyOpExUzs}
                  onChange={(e) => setNum('fixedMonthlyOpExUzs', e.target.value)}
                  className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
                <p className="text-[10px] text-[#526B5D] mt-1">
                  Muhandislik, qo‘llab-quvvatlash, serverlar
                </p>
              </div>

              <div>
                <label htmlFor="bm-csav" className="block font-medium text-[#374B40] mb-1">
                  Mijoz tejami (so‘m/xonadon/oy)
                </label>
                <input
                  id="bm-csav"
                  type="number"
                  min={0}
                  max={25000}
                  step={100}
                  value={input.estimatedCustomerSavingsPerHouseholdUzs}
                  onChange={(e) => setNum('estimatedCustomerSavingsPerHouseholdUzs', e.target.value)}
                  className="w-full h-9 px-2.5 font-mono tabular-nums border border-[#C9DDD0] rounded-lg"
                />
                <p className="text-[10px] text-[#526B5D] mt-1">
                  Korxona yoqilg‘i + reys tejam bahosi
                </p>
              </div>
            </div>

            {/* OpEx & Margin Breakdown Box */}
            <div className="p-3.5 rounded-lg bg-[#F7FAF8] border border-[#E7F0EA] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#42584C]">Doimiy OpEx:</span>
                <span className="font-mono font-semibold text-[#0F1F17]">
                  {formatUzs(result.fixedOpExUzs)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#42584C]">O‘zgaruvchan OpEx:</span>
                <span className="font-mono font-semibold text-[#0F1F17]">
                  {formatUzs(result.variableOpExUzs)}
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-[#DCE7E0]">
                <span className="font-semibold text-[#0F1F17]">Jami oylik OpEx:</span>
                <span className="font-mono font-bold text-[#0F1F17]">
                  {formatUzs(result.totalOpExUzs)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#42584C]">Aholi mobil/veb ilovasi narxi:</span>
                <span className="font-mono font-bold text-[#15803D]">0 so‘m (Bepul)</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right: 12-Month Growth Scenarios SVG Chart + Value Architecture */}
        <div className="lg:col-span-7 space-y-5">
          <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-[#0F1F17]">
                  12 oylik MRR o‘sish ssenariylari (PROGNOZ)
                </h2>
              </div>
              <div className="flex items-center gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <span className="w-2.5 h-0.5 bg-slate-400 inline-block" /> Konservativ (+4%/oy)
                </span>
                <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                  <span className="w-2.5 h-0.5 bg-[#15803D] inline-block" /> Asosiy (+9%/oy)
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                  <span className="w-2.5 h-0.5 bg-emerald-500 inline-block" /> Tezlashgan (+15%/oy)
                </span>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full min-w-[460px] h-auto"
                role="img"
                aria-label="12 oylik MRR o‘sish ssenariylari grafigi"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = chartH - padB - t * (chartH - padT - padB);
                  const valMln = Math.round((maxMrr * t) / 1_000_000);
                  return (
                    <g key={t}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={chartW - padR}
                        y2={y}
                        stroke="#E7F0EA"
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-[#526B5D] text-[10px] font-mono"
                      >
                        {valMln}M
                      </text>
                    </g>
                  );
                })}

                <path
                  d={buildPath((p) => p.conservativeMrrUzs)}
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                />
                <path
                  d={buildPath((p) => p.baseMrrUzs)}
                  fill="none"
                  stroke="#15803D"
                  strokeWidth={2.5}
                />
                <path
                  d={buildPath((p) => p.acceleratedMrrUzs)}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth={2}
                />

                {result.growthScenarios12m.map((p, idx) => (
                  <g key={p.month}>
                    <circle cx={toX(idx)} cy={toY(p.baseMrrUzs)} r={3} fill="#15803D" />
                    <text
                      x={toX(idx)}
                      y={chartH - 10}
                      textAnchor="middle"
                      className="fill-[#526B5D] text-[10px]"
                    >
                      {p.label}
                    </text>
                  </g>
                ))}
              </svg>
            </div>

            {lastMonth && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-[#E7F0EA]">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-[11px] text-slate-600">12-oy Konservativ MRR</p>
                  <p className="font-mono font-bold text-[#0F1F17] mt-0.5">
                    {formatUzs(lastMonth.conservativeMrrUzs)}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[#ECFDF3] border border-[#BBF7D0]">
                  <p className="text-[11px] text-[#14532D]">12-oy Asosiy MRR</p>
                  <p className="font-mono font-bold text-[#14532D] mt-0.5">
                    {formatUzs(lastMonth.baseMrrUzs)}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200">
                  <p className="text-[11px] text-emerald-900">12-oy Tezlashgan MRR</p>
                  <p className="font-mono font-bold text-emerald-900 mt-0.5">
                    {formatUzs(lastMonth.acceleratedMrrUzs)}
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Revenue Streams & Stakeholder Roles */}
          <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#0F1F17]">
                Kim to‘laydi va kim qanday qiymat oladi?
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-lg bg-[#F7FAF8] border border-[#E7F0EA] space-y-1">
                <p className="font-bold text-[#14532D]">Chiqindi tashish korxonasi (To‘lovchi)</p>
                <p className="text-[#42584C]">
                  B2B SaaS obunasini to‘laydi. Yoqilg‘i, bo‘sh reys, jarima xavfi va avtopark nazorati orqali obunadan bir necha barobar ko‘p tejam oladi.
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#F7FAF8] border border-[#E7F0EA] space-y-1">
                <p className="font-bold text-[#0F1F17]">Aholi (0 so‘m — Bepul)</p>
                <p className="text-[#42584C]">
                  Ilovadan bepul foydalanadi: so‘rov yuborish, jadvalni ko‘rish, yig‘imni tasdiqlash yoki e’tiroz bildirish. Rasmiy kommunal tarif o‘zgarmaydi.
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#F7FAF8] border border-[#E7F0EA] space-y-1">
                <p className="font-bold text-[#0F1F17]">YATT / MChJ va Maxsus buyurtmalar</p>
                <p className="text-[#42584C]">
                  Shartnoma asosida doimiy xizmat hamda qurilish/yirik gabaritli chiqindilar bo‘yicha shaffof tijorat oqimi (komissiya modeli alohida).
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2 text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Barcha yuqoridagi moliyaviy raqamlar <strong>PROGNOZ / GIPOTEZA</strong> maqomida bo‘lib, real korxona pilot shartnomalari tuzilgandan so‘ng haqiqiy ma’lumotlar bilan qayta kalibrlanadi.
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

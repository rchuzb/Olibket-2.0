import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  GitCompare,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import type { AppState } from '../shared/types';
import type { AnalyticsSnapshot } from '../shared/analytics';
import { api, type StateEnvelope } from '../lib/api';
import { formatKg, formatNumber } from '../lib/format';

interface PilotEvidencePageProps {
  state: AppState;
  analytics: AnalyticsSnapshot;
  onStateChange: (env: StateEnvelope) => void;
}

const BEFORE_FEATURES = [
  '1. Haydovchi marshrutida faqat birinchi 25 ta nuqta ko‘rsatilgan — katta ko‘chalarda qolgan xonadonlarni yakunlash imkonsiz bo‘lgan.',
  '2. AI samaradorlik simulyatorida marshrut tasdiqlangach, kunlik umumiy talab 104 nuqtadan 46 nuqtaga tushib ketgan.',
  '3. Gemini API 429 kvota cheklovi yuz berganda kesh, qayta urinish va zaxira holati shaffof boshqarilmagan.',
  '4. Texnika buzilganda aholi xabarnomalari 15 ta xonadon bilan cheklangan va keyingi tasdiqlangan reyslar avtomatik qayta ishlanmagan.',
];

const AFTER_FEATURES = [
  '1. Haydovchi panelida 25 nuqta cheklovi butunlay olib tashlandi: qidiruv, filtrlar, sahifalash, keyingi nuqta navigatsiyasi va dublikat himoyasi qo‘shildi.',
  '2. Simulyatorda kutilayotgan, tasdiqlangan, ijrodagi va yakunlangan nuqtalarni takrorlanishsiz jamlaydigan barqaror kunlik talab kesimi joriy etildi.',
  '3. Gemini AI uchun cheklangan eksponensial qayta urinish, 60 soniyalik kesh, dublikat so‘rov birlashtirish, model tanlash va halol zaxira rejimi qo‘shildi.',
  '4. Ma’lumotlar 6 ta qat’iy maqomga ajratildi: HAQIQIY, TAXMINIY, PROGNOZ, DEMO, HAYDOVCHI KIRITGAN, TASDIQLANGAN.',
  '5. So‘rovlar birlashtirilishi va majburiy muddat uzaytirilmasligi, bir vaqtda takroriy faol reys bloklanishi hamda maxsus texnika/haydovchi toifa (C/CE) nazorati joriy etildi.',
  '6. Texnika buzilganda barcha ta’sirlangan xonadonlar to‘liq ogohlantiriladi, keyingi tasdiqlangan reyslar ham zaxiraga yoki shoshilinch navbatga o‘tkaziladi.',
  '7. Korxona uchun 10 parametrli ROI kalkulyatori hamda B2B SaaS Biznes modeli (aholi uchun 0 so‘m) ishlab chiqildi.',
  '8. Aholi xizmat e’tirozi (nizo) jarayoni, dispetcher dalil so‘rashi, qayta xizmat tayinlash va to‘liq vaqt belgili audit jurnali qo‘shildi.',
  '9. Toshkent asosiy bazasini saqlagan holda Jizzax shahri uchun alohida sintetik DEMO pilot hududi qo‘shildi.',
  '10. 10 bosqichli interaktiv "Xakaton demo" taqdimot rejimi va avtomatlashtirilgan regressiya testlari to‘plami yaratildi.',
];

export function PilotEvidencePage({
  state,
  analytics,
  onStateChange,
}: PilotEvidencePageProps) {
  const [role, setRole] = useState('');
  const [org, setOrg] = useState('');
  const [summary, setSummary] = useState('');
  const [verifiedBy, setVerifiedBy] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const interviews = state.pilotInterviews ?? [];

  const handleAddInterview = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const env = await api.addPilotInterview({
        intervieweeRole: role,
        organizationOrMahalla: org,
        summaryUz: summary,
        verifiedBy: verifiedBy || 'Pilot jamoasi',
      });
      onStateChange(env);
      setRole('');
      setOrg('');
      setSummary('');
      setVerifiedBy('');
      setNotice('Tasdiqlangan dala suhbati yozuvi audit jurnali bilan saqlandi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suhbat yozuvini saqlashda xatolik.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-5 border-b border-[#DCE7E0]">
        <p className="text-xs font-medium text-[#15803D] mb-1">
          Halol muhandislik va pilot dalillari · Soxta suhbatlar va uydirma kelishuvlarsiz
        </p>
        <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17]">
          Pilot va gipoteza natijalari
        </h1>
        <p className="text-sm text-[#42584C] mt-1">
          Platforma evolyutsiyasi (avvalgi holat → yangilangan holat), tasdiqlangan faktlar va hali real dala sinovida tekshirilishi kerak bo‘lgan farazlarning shaffof reyestri.
        </p>
      </div>

      {/* Zero Fabrication Notice */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="text-xs text-amber-950 space-y-1">
          <p className="font-bold">
            Shaffoflik bayonoti: Tasdiqlangan dala suhbatlari soni halol tarzda {interviews.length} ta sifatida ko‘rsatilmoqda
          </p>
          <p>
            Tizimda uydirma mijoz intervyulari, imzolanmagan shartnomalar, soxta so‘rovnoma natijalari yoki tasdiqlanmagan pilot tejamkorlik raqamlari kiritilmagan. Haqiqiy suhbatlar o‘tkazilgach, quyidagi shakl orqali sana va mas’ul shaxs bilan kiritiladi.
          </p>
        </div>
      </div>

      {/* Before vs After Evolution */}
      <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <GitCompare className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[#0F1F17]">
            Mahsulot evolyutsiyasi: Avvalgi holat (4 ta cheklov) → Yangilangan tizim (10 ta yechim)
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-red-50/50 border border-red-200 space-y-2.5">
            <p className="font-bold text-red-900">Avvalgi versiyada aniqlangan 4 ta asosiy muammo</p>
            <ul className="space-y-2 text-red-950/90">
              {BEFORE_FEATURES.map((item) => (
                <li key={item} className="leading-relaxed">
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="p-4 rounded-xl bg-[#ECFDF3]/70 border border-[#BBF7D0] space-y-2.5">
            <p className="font-bold text-[#14532D]">Yangilangan versiyada amalga oshirilgan 10 ta yaxshilanish</p>
            <ul className="space-y-1.5 text-[#14532D]">
              {AFTER_FEATURES.map((item) => (
                <li key={item} className="leading-relaxed">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 9 Structured Pilot Evidence Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        {/* 1. Hypothesis */}
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-2">
          <p className="text-[11px] font-bold text-[#15803D]">1-BO‘LIM · ASOSIY GIPOTEZA</p>
          <h3 className="font-display text-sm font-bold text-[#0F1F17]">
            Sig‘imga mos AI rejalashtirish va aholi tasdig‘i operatsion xarajatlarni pasaytiradi
          </h3>
          <p className="text-[#42584C] leading-relaxed">
            Gipoteza: O‘zbekiston shahar va tumanlaridagi sanitar tozalash korxonalari VMQ №95 / №648 muddatlarini buzmagan holda yuk sig‘imi (3 200 kg) bo‘yicha deterministik + AI rejalashtirishni joriy etsa, ortiqcha bo‘sh reyslar va yoqilg‘i sarfi sezilarli kamayadi, aholi e’tirozlari esa shaffof hal etiladi.
          </p>
        </section>

        {/* 2. Methodology */}
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-2">
          <p className="text-[11px] font-bold text-[#15803D]">2-BO‘LIM · METODOLOGIYA</p>
          <h3 className="font-display text-sm font-bold text-[#0F1F17]">
            Teng qamrovli simulyatsiya + izolyatsiya qilingan pilot sessiyalar
          </h3>
          <p className="text-[#42584C] leading-relaxed">
            Har qanday samaradorlik da’vosi aynan bir xil xonadon soni, chiqindi vazni, mashina sig‘imi va qonuniy muddatlar ostida tekshiriladi. Real pilot bosqichida 14 kunlik baza o‘lchovi (OlibKetsiz) 14 kunlik optimallashtirilgan davr (OlibKet bilan) bilan GPS, yoqilg‘i cheklari va poligon tarozi dalolatnomalari orqali taqqoslanadi.
          </p>
        </section>

        {/* 3. Verified Interview Count + Logging Form */}
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold text-[#15803D]">
                3-BO‘LIM · TASDIQLANGAN DALA SUHBATLARI REYESTRI
              </p>
              <h3 className="font-display text-base font-bold text-[#0F1F17]">
                Joriy tasdiqlangan suhbatlar soni: {interviews.length} ta
              </h3>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-[#F7FAF8] border border-[#DCE7E0] font-mono text-[11px] text-[#374B40]">
              Manba: HAQIQIY kiritmalar (boshlang‘ich = 0)
            </span>
          </div>

          {interviews.length === 0 ? (
            <div className="p-3.5 rounded-lg bg-[#F7FAF8] border border-[#E7F0EA] text-[#42584C]">
              Hozircha tasdiqlangan dala intervyusi kiritilmagan (0 ta). Pilot suhbatlari o‘tkazilgach, quyidagi forma orqali qayd etish mumkin.
            </div>
          ) : (
            <div className="space-y-2">
              {interviews.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-lg bg-[#ECFDF3]/60 border border-[#BBF7D0] flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                >
                  <div>
                    <p className="font-semibold text-[#0F1F17]">
                      {item.respondentRole} — {item.district}
                    </p>
                    <p className="text-[#374B40] mt-0.5">{item.keyFindingUz}</p>
                  </div>
                  <div className="text-[11px] text-[#526B5D] shrink-0 text-right">
                    <p className="font-mono">{item.date}</p>
                    <p>Tasdiqlovchi: {item.verifiedBy}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAddInterview} className="pt-3 border-t border-[#E7F0EA] space-y-3">
            <p className="font-semibold text-[#0F1F17]">
              Yangi tasdiqlangan dala suhbatini qo‘shish
            </p>
            {error && <p className="text-red-700 font-medium">{error}</p>}
            {notice && <p className="text-emerald-700 font-medium">{notice}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                placeholder="Suhbatdosh roli (masalan, Dispetcher)"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="h-9 px-3 border border-[#C9DDD0] rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Tashkilot yoki mahalla nomi"
                value={org}
                onChange={(e) => setOrg(e.target.value)}
                className="h-9 px-3 border border-[#C9DDD0] rounded-lg"
              />
              <input
                type="text"
                placeholder="Tasdiqlovchi shaxs F.I.Sh."
                value={verifiedBy}
                onChange={(e) => setVerifiedBy(e.target.value)}
                className="h-9 px-3 border border-[#C9DDD0] rounded-lg"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                required
                placeholder="Suhbatdan olingan aniq fakt va xulosa (kamida 10 ta belgi)"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="flex-1 h-9 px-3 border border-[#C9DDD0] rounded-lg"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-1.5 px-4 h-9 bg-[#15803D] hover:bg-[#166534] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{submitting ? 'Saqlanmoqda...' : 'Suhbatni qayd etish'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* 4. Key Findings */}
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-2">
          <p className="text-[11px] font-bold text-[#15803D]">4-BO‘LIM · ASOSIY TOPILMALAR</p>
          <h3 className="font-display text-sm font-bold text-[#0F1F17]">
            Tizim auditi va operatsion sinovlarda aniqlangan muhim omillar
          </h3>
          <ul className="space-y-1.5 text-[#42584C] list-disc pl-4">
            <li>Katta ko‘chalarni 3 200 kg yuk sig‘imi bo‘yicha ko‘p reysga bo‘lish haydovchi ortiqcha yuklanishini oldini oladi.</li>
            <li>Aholi tasdig‘i va e’tiroz mexanizmi haydovchi kiritgan yozuvlarni mustaqil tekshirish imkonini beradi.</li>
            <li>AI modelida 429 cheklovi yuz berganda deterministik zaxira tizim uzluksizligini saqlab qoladi.</li>
          </ul>
        </section>

        {/* 5. Supporting Documents */}
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-2">
          <p className="text-[11px] font-bold text-[#15803D]">5-BO‘LIM · HUQUQIY VA TEXNIK ASOSLAR</p>
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-[#0F1F17]">
              Qo‘llab-quvvatlovchi me’yoriy hujjatlar
            </h3>
          </div>
          <ul className="space-y-1.5 text-[#42584C] list-disc pl-4">
            <li>O‘zR VMQ №95 (06.02.2019) 16-bandi va VMQ №648 (16.10.2025) tahriri — majburiy olib chiqish davriyligi (lex.uz/docs/-4191475).</li>
            <li>IPCC / DEFRA standart dizel emissiya koeffitsiyenti (2.68 kg CO2 / litr, tahrirlanuvchi).</li>
            <li>Toza Makon va poligon elektron tarozi ma’lumotlari uchun hujjatlashtirilgan JSON/CSV eksport sxemalari.</li>
          </ul>
        </section>

        {/* 6. Product Changes */}
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-2">
          <p className="text-[11px] font-bold text-[#15803D]">6-BO‘LIM · MAHSULOTDAGI O‘ZGARISHLAR</p>
          <h3 className="font-display text-sm font-bold text-[#0F1F17]">
            Audit asosida joriy etilgan arxitektura kafolatlari
          </h3>
          <p className="text-[#42584C] leading-relaxed">
            Server tomonida takroriy faol reyslar, sig‘imdan ortiq yuklash, malakasiz haydovchi tayinlash va muddatni sun’iy uzaytirish qat’iy bloklandi. Har bir muhim maqom o‘zgarishi audit jurnaliga vaqt belgisi bilan yoziladi.
          </p>
        </section>

        {/* 7. Pilot Plan */}
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-2">
          <p className="text-[11px] font-bold text-[#15803D]">7-BO‘LIM · PILOT JORIY ETISH REJASI</p>
          <h3 className="font-display text-sm font-bold text-[#0F1F17]">
            Toshkent va Jizzax uchun bosqichli sinov rejasi (kelishuv hali tuzilmagan)
          </h3>
          <ul className="space-y-1.5 text-[#42584C] list-disc pl-4">
            <li>1-bosqich (2 hafta): 1 ta sanitar korxona, 2 ta mahalla va 3 ta mashinada baza o‘lchovini yig‘ish.</li>
            <li>2-bosqich (4 hafta): Dispetcher tasdig‘i + Haydovchi GPS/QR + Aholi tasdig‘ini parallel ishga tushirish.</li>
            <li>3-bosqich (2 hafta): Poligon tarozi chiptalari va haqiqiy yoqilg‘i cheklari bilan yakuniy ROI hisobotini tuzish.</li>
          </ul>
        </section>

        {/* 8. Measured KPIs from Live Session */}
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-3">
          <p className="text-[11px] font-bold text-[#15803D]">8-BO‘LIM · JORIY SESSIYA O‘LCHOVLARI</p>
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-[#0F1F17]">
              Joriy DEMO sessiyada qayd etilgan real amallar
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-2.5 rounded-lg bg-[#F7FAF8] border border-[#E7F0EA]">
              <p className="text-[10px] text-[#526B5D]">HAYDOVCHI KIRITGAN</p>
              <p className="font-mono font-bold text-sm text-[#0F1F17]">
                {formatKg(analytics.driverReportedWeightKg)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[#ECFDF3] border border-[#BBF7D0]">
              <p className="text-[10px] text-[#14532D]">TASDIQLANGAN (Aholi)</p>
              <p className="font-mono font-bold text-sm text-[#14532D]">
                {formatKg(analytics.confirmedWeightKg)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[#F7FAF8] border border-[#E7F0EA]">
              <p className="text-[10px] text-[#526B5D]">Audit jurnali yozuvlari</p>
              <p className="font-mono font-bold text-sm text-[#0F1F17]">
                {formatNumber(analytics.auditLogCount)} ta
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[#F7FAF8] border border-[#E7F0EA]">
              <p className="text-[10px] text-[#526B5D]">Ochiq nizolar (e’tirozlar)</p>
              <p className="font-mono font-bold text-sm text-[#0F1F17]">
                {formatNumber(analytics.openDisputesCount)} ta
              </p>
            </div>
          </div>
        </section>

        {/* 9. Pending Validation */}
        <section className="bg-white border border-[#DCE7E0] rounded-xl p-5 space-y-2">
          <p className="text-[11px] font-bold text-amber-700">
            9-BO‘LIM · REAL PILOTDA TASDIQLANISHI KUTILAYOTGAN JIHATLAR
          </p>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-700" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-[#0F1F17]">
              Hali tasdiqlanmagan va tekshirishni talab qiladigan masalalar
            </h3>
          </div>
          <ul className="space-y-1.5 text-[#42584C] list-disc pl-4">
            <li>Haqiqiy yoqilg‘i sarfi tejami (real yoqilg‘i kartalari va OSRM/yo‘l marshruti masofasi bilan).</li>
            <li>B2B SaaS narx gipotezasining (1 000 so‘m/xonadon/oy) korxonalar tomonidan qabul qilinishi.</li>
            <li>Toza Makon davlat axborot tizimi va poligon elektron tarozilari bilan to‘g‘ridan-to‘g‘ri API ulanishi.</li>
            <li>Aholining Telegram Mini App / QR tasdiqlash faolligi (haqiqiy mahalla sharoitida).</li>
          </ul>
          <p className="text-[11px] text-emerald-800 font-medium pt-1 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            Barcha ochiq nuqtalar shaffof qayd etilgan — soxta kafolat berilmaydi.
          </p>
        </section>
      </div>
    </div>
  );
}

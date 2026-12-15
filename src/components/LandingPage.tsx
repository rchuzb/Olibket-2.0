import { useState } from 'react';
import {
  ArrowRight,
  Building2,
  Cpu,
  Home,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import type { AppState, RoleId } from '../shared/types';
import type { AnalyticsSnapshot } from '../shared/analytics';
import { formatKg, formatNumber } from '../lib/format';

interface LandingPageProps {
  state: AppState;
  analytics: AnalyticsSnapshot;
  pendingObligationsCount: number;
  onSelectRole: (role: RoleId) => void;
}

import heroImg from '../assets/images/hero_olibket_fleet_1797327882486.jpg';
import specialImg from '../assets/images/special_waste_service_1797327881225.jpg';

const HERO_IMG = heroImg;
const SPECIAL_IMG = specialImg;

const ROLE_CARDS: Array<{
  id: RoleId;
  title: string;
  subtitle: string;
  description: string;
  icon: typeof Home;
  cta: string;
}> = [
  {
    id: 'aholi',
    title: 'Aholi',
    subtitle: 'Xonadon kabineti',
    description:
      'Chiqindi olib ketish so‘rovini yuborish, hajmni belgilash, mahalla jadvalini ko‘rish, yig‘imni tasdiqlash, maxsus chiqindi buyurtma qilish va shikoyat qoldirish.',
    icon: Home,
    cta: 'Aholi kabinetini ochish',
  },
  {
    id: 'haydovchi',
    title: 'Haydovchi',
    subtitle: 'Reys va bort nazorati',
    description:
      'Tasdiqlangan marshrutlarni bajarish, har bir xonadon bo‘yicha haqiqiy vaznni kiritish, yuk tushirishni qayd etish va texnik nosozlikda zaxira texnikaga o‘tkazish.',
    icon: Truck,
    cta: 'Haydovchi panelini ochish',
  },
  {
    id: 'dispetcher',
    title: 'AI dispetcher',
    subtitle: 'Markaziy boshqaruv va Gemini AI',
    description:
      'Aholi so‘rovlari, majburiy muddatlar va 3 200 kg sig‘im asosida AQLLI REJALASHTIRISH, ko‘chalarni reyslarga bo‘lish, tasdiqlash va avtoparkni sozlash.',
    icon: Cpu,
    cta: 'AI dispetcherni ochish',
  },
  {
    id: 'biznes',
    title: 'Biznes',
    subtitle: 'YATT va MChJ xizmatlari',
    description:
      'YATT hamda MChJ korxonalarini ro‘yxatdan o‘tkazish, muntazam xizmat shartnomalarini rasmiylashtirish, qurilish va yirik gabaritli chiqindilarga buyurtma berish.',
    icon: Building2,
    cta: 'Biznes kabinetini ochish',
  },
  {
    id: 'admin',
    title: 'Administrator',
    subtitle: 'Boshqaruv va tahlil hisobotlari',
    description:
      'Mahallalar, ko‘chalar, 300 ta xonadon, texnika, haydovchilar, bizneslar, tariflar va haqiqiy, taxminiy hamda DEMO yozuvlar ajratilgan analitik hisobotlar.',
    icon: ShieldCheck,
    cta: 'Administrator panelini ochish',
  },
];

export function LandingPage({
  state,
  analytics,
  pendingObligationsCount,
  onSelectRole,
}: LandingPageProps) {
  const [heroImgError, setHeroImgError] = useState(false);
  const [specialImgError, setSpecialImgError] = useState(false);

  return (
    <div className="min-h-screen bg-[#F7FAF8] text-[#0F1F17]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#DCE7E0]">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#bosh-sahifa"
            className="font-display text-xl font-extrabold tracking-tight text-[#14532D] whitespace-nowrap shrink-0"
          >
            OlibKet
          </a>

          <nav
            aria-label="Asosiy navigatsiya"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#374B40]"
          >
            <a href="#rollar" className="hover:text-[#15803D] transition-colors whitespace-nowrap shrink-0">
              Rollar
            </a>
            <a href="#ishlash-tartibi" className="hover:text-[#15803D] transition-colors whitespace-nowrap shrink-0">
              Ishlash tartibi
            </a>
            <a href="#maxsus-xizmat" className="hover:text-[#15803D] transition-colors whitespace-nowrap shrink-0">
              Maxsus chiqindi
            </a>
            <a href="#demo-malumotlar" className="hover:text-[#15803D] transition-colors whitespace-nowrap shrink-0">
              Namuna baza
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onSelectRole('dispetcher')}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15803D]"
            >
              AI dispetcher
            </button>
          </div>
        </div>
      </header>

      <main id="bosh-sahifa" className="max-w-[1280px] mx-auto px-6">
        {/* Hero 2-column stretch split */}
        <section className="py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div>
              <p className="text-sm font-medium text-[#15803D] mb-4">
                O‘zbekiston mahallalari uchun aqlli chiqindi logistikasi · Ro‘yxatdan o‘tishsiz demo sessiya
              </p>
              <h1
                className="font-display font-extrabold tracking-tight text-[#0F1F17] leading-[1.08] mb-5"
                style={{ fontSize: 'clamp(2.35rem, 4vw, 3.6rem)', textWrap: 'balance' }}
              >
                Toza ko‘cha. Aniq xizmat.
              </h1>
              <p className="text-base lg:text-lg text-[#42584C] leading-relaxed max-w-xl mb-8">
                OlibKet aholi so‘rovlari, majburiy yig‘im muddatlari, 3 200 kg texnika sig‘imi va
                Gemini sun’iy intellekti asosida aniq marshrutlar tuzadi. Istalgan rolni tanlang —
                barcha beshta panel bitta jonli ma’lumotlar bazasida ishlaydi.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onSelectRole('dispetcher')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15803D]"
              >
                <span>AI dispetcherni sinash</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <a
                href="#rollar"
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#14532D] bg-white border border-[#C9DDD0] hover:bg-[#ECFDF3] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Barcha 5 ta rolni ko‘rish
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[300px] rounded-xl overflow-hidden border border-[#DCE7E0] bg-[#ECFDF3]">
              {!heroImgError ? (
                <img
                  src={HERO_IMG}
                  alt="OlibKet yashil va oq maxsus chiqindi yig‘ish mashinasi Toshkent mahalla ko‘chasida"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#ECFDF3] to-[#D1FAE5]">
                  <Truck className="w-14 h-14 text-[#15803D] mb-3" />
                  <p className="font-display font-bold text-[#14532D]">OlibKet Avtoparki</p>
                  <p className="text-sm text-[#42584C]">3 200 kg sig‘imli pilot texnika</p>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Full-width 4-column live KPI strip below hero */}
        <section
          id="demo-malumotlar"
          aria-label="Jonli demo ko‘rsatkichlar"
          className="grid grid-cols-2 lg:grid-cols-4 border-y border-[#DCE7E0] bg-white rounded-xl overflow-hidden border mb-14"
        >
          <div className="p-5 border-b lg:border-b-0 border-r border-[#DCE7E0]">
            <p className="text-xs text-[#526B5D] mb-1">Qamrov hududi · DEMO baza</p>
            <p className="font-display text-2xl font-bold text-[#0F1F17] tabular-nums">
              {state.mahallas.length} mahalla / {state.streets.length} ko‘cha
            </p>
            <p className="text-xs text-[#42584C] mt-1 tabular-nums">
              Jami {formatNumber(state.households.length)} ta xonadon
            </p>
          </div>
          <div className="p-5 border-b lg:border-b-0 lg:border-r border-[#DCE7E0]">
            <p className="text-xs text-[#526B5D] mb-1">Pilot texnika sig‘imi</p>
            <p className="font-display text-2xl font-bold text-[#15803D] tabular-nums">
              3 200 kg
            </p>
            <p className="text-xs text-[#42584C] mt-1 tabular-nums">
              {state.vehicles.length} ta texnika (pilot, zaxira, maxsus)
            </p>
          </div>
          <div className="p-5 border-r border-[#DCE7E0]">
            <p className="text-xs text-[#526B5D] mb-1">Kutilayotgan majburiyatlar</p>
            <p className="font-display text-2xl font-bold text-[#0F1F17] tabular-nums">
              {formatNumber(pendingObligationsCount)} nuqta
            </p>
            <p className="text-xs text-[#42584C] mt-1 tabular-nums">
              {state.requests.filter((r) => r.status === 'Kutilmoqda').length} ta aholi so‘rovi navbatda
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#526B5D] mb-1">Yakunlangan reyslar</p>
            <p className="font-display text-2xl font-bold text-[#0F1F17] tabular-nums">
              {analytics.completedTripsTotal} reys
            </p>
            <p className="text-xs text-[#42584C] mt-1 tabular-nums">
              Haqiqiy: {formatKg(analytics.actualMeasuredWeightKg)} · DEMO: {formatKg(analytics.demoBaselineWeightKg)}
            </p>
          </div>
        </section>

        {/* Five Large Role Cards */}
        <section id="rollar" className="pb-16">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs font-medium text-[#15803D] mb-1.5">
                Tezkor kirish · Parol va ro‘yxatdan o‘tish talab qilinmaydi
              </p>
              <h2 className="font-display text-2xl lg:text-3xl font-bold text-[#0F1F17] tracking-tight">
                Ish rolini tanlang
              </h2>
            </div>
            <p className="text-sm text-[#42584C] max-w-md">
              Barcha beshta rol alohida demo sessiyangizdagi bitta umumiy ma’lumotlar bazasini real vaqtda yangilaydi.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {ROLE_CARDS.map((card, index) => {
              const Icon = card.icon;
              const isCentral = card.id === 'dispetcher';
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onSelectRole(card.id)}
                  className={`group text-left p-6 rounded-xl border transition-all duration-150 cursor-pointer flex flex-col justify-between min-h-[228px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15803D] ${
                    isCentral
                      ? 'bg-[#14532D] text-white border-[#14532D] hover:bg-[#166534] lg:col-span-2'
                      : 'bg-white text-[#0F1F17] border-[#DCE7E0] hover:border-[#15803D]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 ${
                            isCentral ? 'bg-white/15 text-white' : 'bg-[#ECFDF3] text-[#15803D]'
                          }`}
                        >
                          <Icon className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <div>
                          <p
                            className={`text-xs ${
                              isCentral ? 'text-emerald-200' : 'text-[#526B5D]'
                            }`}
                          >
                            0{index + 1}. {card.subtitle}
                          </p>
                          <h3 className="font-display text-xl font-bold tracking-tight">
                            {card.title}
                          </h3>
                        </div>
                      </div>
                    </div>

                    <p
                      className={`text-sm leading-relaxed mb-6 ${
                        isCentral ? 'text-emerald-50/90 max-w-2xl' : 'text-[#42584C]'
                      }`}
                    >
                      {card.description}
                    </p>
                  </div>

                  <div
                    className={`inline-flex items-center gap-2 text-sm font-semibold ${
                      isCentral
                        ? 'text-white group-hover:translate-x-0.5'
                        : 'text-[#15803D] group-hover:translate-x-0.5'
                    } transition-transform`}
                  >
                    <span>{card.cta}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* End-to-End Connected Workflow Proof */}
        <section id="ishlash-tartibi" className="py-12 border-t border-[#DCE7E0]">
          <div className="mb-8">
            <p className="text-xs font-medium text-[#15803D] mb-1.5">Yagona uzluksiz zanjir</p>
            <h2 className="font-display text-2xl font-bold text-[#0F1F17]">
              So‘rovdan hisobotgacha to‘liq integratsiya
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { step: '01', title: 'Aholi so‘rovi', desc: 'Xonadon taxminiy kg va muddat bilan so‘rov yuboradi.' },
              { step: '02', title: 'AI rejalashtirish', desc: 'Gemini + sig‘im algoritmi ko‘chani reyslarga ajratadi.' },
              { step: '03', title: 'Tasdiqlash', desc: 'Dispetcher marshrutni tasdiqlaydi yoki tahrirlaydi.' },
              { step: '04', title: 'Haydovchi ijrosi', desc: 'Chiqindi olinadi, vazn kiritiladi va poligonga tushiriladi.' },
              { step: '05', title: 'Aholi tasdig‘i', desc: 'Xonadon xizmat bajarilganini bir tugma bilan tasdiqlaydi.' },
              { step: '06', title: 'Jonli analitika', desc: 'Haqiqiy vazn, qamrov va yoqilg‘i tejamkorligi yangilanadi.' },
            ].map((item) => (
              <div key={item.step} className="p-4 bg-white border border-[#DCE7E0] rounded-xl">
                <p className="font-mono text-xs font-semibold text-[#15803D] mb-2">{item.step}.</p>
                <h3 className="font-display text-sm font-bold text-[#0F1F17] mb-1">{item.title}</h3>
                <p className="text-xs text-[#42584C] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Special Waste Feature Spotlight */}
        <section id="maxsus-xizmat" className="py-12 border-t border-[#DCE7E0] grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-5">
            <div className="h-full min-h-[240px] rounded-xl overflow-hidden border border-[#DCE7E0] bg-[#ECFDF3]">
              {!specialImgError ? (
                <img
                  src={SPECIAL_IMG}
                  alt="OlibKet maxsus texnikasi qurilish va yirik gabaritli chiqindilarni yuklamoqda"
                  referrerPolicy="no-referrer"
                  onError={() => setSpecialImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
                  <Truck className="w-10 h-10 text-[#15803D] mb-2" />
                  <p className="font-display font-bold text-[#14532D]">Maxsus chiqindi xizmati</p>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-[#DCE7E0] rounded-xl p-7 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-[#15803D] mb-2">
                Qurilish va yirik gabaritli chiqindilar · Biznes va aholi uchun
              </p>
              <h2 className="font-display text-2xl font-bold text-[#0F1F17] mb-3">
                Narx taklifi, mos maxsus texnika va shaffof bajarilish
              </h2>
              <p className="text-sm text-[#42584C] leading-relaxed mb-6">
                Ta’mirdan chiqqan qurilish qoldiqlari hamda eski mebel va texnikalar oddiy maishiy
                mashinalarga emas, balki faqat mos KamAZ 53605 Maxsus texnikasiga biriktiriladi.
                Buyurtmachi narx taklifini tasdiqlaganidan so‘ng reys ochiladi va bajarilgan vazn
                analitikada alohida qayd etiladi.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onSelectRole('aholi')}
                className="px-4 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Aholi maxsus buyurtmasi
              </button>
              <button
                type="button"
                onClick={() => onSelectRole('biznes')}
                className="px-4 py-2.5 text-sm font-semibold text-[#14532D] bg-[#ECFDF3] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Biznes (YATT / MChJ) bo‘limi
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#DCE7E0] bg-white mt-8">
        <div className="max-w-[1280px] mx-auto px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#526B5D]">
          <div className="flex items-center gap-3">
            <span className="font-display font-bold text-[#14532D] text-sm">OlibKet</span>
            <span aria-hidden="true">·</span>
            <span>Toza ko‘cha. Aniq xizmat.</span>
          </div>
          <p>O‘zbekiston uchun sun’iy intellekt asosidagi chiqindi yig‘ish va logistika platformasi</p>
        </div>
      </footer>
    </div>
  );
}

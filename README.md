# OlibKet — Toza ko‘cha. Aniq xizmat.

O‘zbekiston mahallalari, kommunal xizmat korxonalari, tadbirkorlar (YATT/MChJ) va hududiy nazorat organlari uchun sun’iy intellekt asosidagi chiqindi yig‘ish hamda logistika boshqaruv platformasi.

---

## 1. Platforma imkoniyatlari

### 5 ta tezkor ish roli (ro‘yxatdan o‘tish va parolsiz demo kirish)
Bosh sahifada darhol 5 ta rol kartasi ochiladi va barcha rollar bitta ajratilgan persistent demo sessiyada (`.data/sessions/<sessionId>.json`) real vaqtda bir xil ma’lumotlar bazasini yangilaydi:

1. **Aholi** — chiqindi olib ketish so‘rovi yuborish, hajm tanlash, mahalla jadvalini ko‘rish, bildirishnomalar, yig‘imni tasdiqlash, maxsus chiqindi buyurtmasi va shikoyatlar.
2. **AI dispetcher** — markaziy boshqaruv paneli: **AQLLI REJALASHTIRISH** (3 200 kg sig‘imga mos marshrutlar, katta ko‘chalarni bir nechta reysga bo‘lish, yuk tushirish bosqichlari), Virtual AI Kopilot (Google Gemini + deterministik vositalar), marshrutlarni tasdiqlash/tahrirlash/rad etish, avtopark sozlamalari va maxsus buyurtmalarga narx taklifi berish.
3. **Haydovchi** — tasdiqlangan marshrutlarni bajarish (`Reysni boshlash`, `Chiqindi olindi`, `Chiqindi yo‘q`, `Mashina to‘ldi`, `Yuk tushirildi`, `Mashina buzildi`, `Reysni yakunlash`), ortiqcha yuklanishni bloklash va nosozlikda bajarilgan xonadonlarni saqlab qolgan holda zaxira texnikaga o‘tkazish.
4. **Biznes** — YATT va MChJ ro‘yxatdan o‘tkazish (STIR takrorlanishini tekshirish), muntazam xizmat shartnomalari (faol shartnomalar avtomatik AI rejasiga tushadi), qurilish va yirik gabaritli chiqindilar buyurtmasi.
5. **Administrator** — mahallalar, ko‘chalar, 300 ta xonadon, texnika, haydovchilar, bizneslar, hududiy tariflar, shikoyatlar hamda haqiqiy/prognoz/DEMO yozuvlari alohida ajratilgan analitik hisobotlar.

### 5 ta AI intellekt va monitoring moduli
- **AI samaradorlik simulyatori** — an’anaviy (qo‘lda) va OlibKet AI optimallashtirilgan rejalashtirishni **teng xizmat qamrovida** yonma-yon taqqoslash.
- **To‘planish prognozi** — 24 / 48 / 72 soatlik ko‘cha kesimidagi chiqindi to‘planish prognozi, tarixiy tasdiqlangan vaznlar asosida noaniqlik oralig‘ini pasaytirish.
- **Mahalla xaritasi** — interaktiv Leaflet issiqlik xaritasi (talab, kechikkan majburiyatlar, shikoyatlar va marshrut chiziqlari).
- **Ekologik ta’sir** — yoqilg‘i sarfi, xarajatlar, CO2 chiqindilari va sozlanadigan emissiya koeffitsiyentlari.
- **Hududiy monitoring** — ruxsat etilgan hududiy administrator rejimi bilan tuman/korxona/mahalla SLA va qamrov monitoringi.

---

## 2. Ma’lumotlar shaffofligi va xavfsizlik kafolatlari

- **Aniq ma’lumotlar chegarasi**: Barcha hisobotlarda `HAQIQIY` (haydovchi kiritgan va tasdiqlangan vaznlar), `PROGNOZ` (algoritmik hisob-kitob), `DEMO` va `SINTETIK_DEMO` yozuvlari qat’iy ajratilgan; soxta tejamkorlik yaratilmaydi.
- **Sessiya ajratilishi va ma’lumotlar xavfsizligi**: Har bir tashrif buyuruvchi server tomonidan beriladigan himoyalangan cookie orqali alohida demo ma’lumotlar fayliga ega bo‘ladi, barcha o‘zgartirish so‘rovlari va hududiy monitoring kirishi serverda tekshiriladi hamda foydalanuvchi kiritgan matnlar xarita va interfeysda xavfsiz ko‘rsatiladi.
- **Inson tasdig‘i nazorati**: Gemini AI Kopilot barcha hisob-kitoblarni real persistent ma’lumotlar ustidagi deterministik funksiyalar orqali bajaradi va birorta ham marshrutni dispetcher tasdig‘isiz avtomatik tasdiqlamaydi.

---

## 3. Ishga tushirish va Production (Cloud Run)

### Talab qilinadigan muhit o‘zgaruvchilari (`.env.example`)
- `GEMINI_API_KEY` — Google Gemini API kaliti (faqat server tomonida ishlatiladi)
- `PORT` — server porti (standart `3000`)

### Buyruqlar
```bash
# Kutubxonalarni o‘rnatish
npm install

# Ishlab chiqish rejimi (Vite + Express port 3000)
npm run dev

# Deterministik rejalashtirish va hisob-kitob testlari
npx tsx --test src/shared/planner.test.ts

# Production build va ishga tushirish
npm run build
NODE_ENV=production PORT=3000 node server.ts
```

Health check endpoint: `GET /health` → `200 OK`

---

## 4. Xakaton taqdimoti uchun 3 daqiqalik jonli demo ssenariysi

Taqdimotdan oldin yon paneldagi **«Demo bazani tiklash»** tugmasini bosing (2 mahalla, 4 ko‘cha, 300 xonadon, 3 texnika boshlang‘ich holatga qaytadi).

### 0:00 – 0:30 | Tezkor 5-rolga kirish va muammo qo‘yilishi
1. Bosh sahifada (`Toza ko‘cha. Aniq xizmat.`) 5 ta rol kartasini ko‘rsating: parolsiz va ro‘yxatdan o‘tishsiz bir bosishda istalgan rol ochiladi.
2. **Aholi** kartasini bosing, bitta xonadon uchun tezkor chiqindi so‘rovi yuboring (masalan, 40 kg) va yuqoridagi rol almashtirgichdan bir zumda **AI dispetcher** paneliga o‘ting — barcha 5 rol bitta real ma’lumotlar bazasida ishlayotganini ko‘rsating.

### 0:30 – 1:25 | AI Dispetcher va 3 200 kg sig‘im bo‘yicha ko‘chani reyslarga bo‘lish
1. **AI dispetcher** panelida **«AQLLI REJALASHTIRISH»** tugmasini bosing.
2. Natijani ko‘rsating: pilot texnika sig‘imi **3 200 kg** bo‘lgani uchun yuklamasi sig‘imdan oshgan **Bunyodkor ko‘chasi** avtomatik ravishda **2 ta alohida reysga** ajratiladi va ikkinchi reys oldidan poligonda yuk tushirish majburiy qilib qo‘yiladi.
3. Istalgan savol bilan **Virtual AI Kopilot**ga murojaat qiling (masalan: *«Bugungi eng dolzarb majburiyatlar va samaradorlikni tahlil qil»*) — AI taklif berishini, lekin yakuniy qarorni inson (dispetcher) tasdiqlashini ta’kidlang.
4. Taklif etilgan 1-reys va 2-reysni **«Tasdiqlash»** tugmasi bilan tasdiqlang.

### 1:25 – 2:20 | Haydovchi ijrosi va reys o‘rtasida nosozlikdan tiklanish
1. **Haydovchi** paneliga o‘ting va tasdiqlangan 1-reysda **«Reysni boshlash»** tugmasini bosing.
2. 1–2 ta xonadon uchun **«Chiqindi olindi»** tugmasini bosing (bort yuklamasi real vaqtda ortadi va 3 200 kg chegarasidan oshish bloklanadi).
3. **«Mashina buzildi»** tugmasini bosing va nosozlik sababini kiriting:
   - Yig‘ib olingan xonadonlar yo‘qotilmaydi va saqlanib qoladi.
   - Qolgan xonadonlar uchun tizim darhol zaxira texnikani (`ISUZU NPR 75L Zaxira`) tavsiya qiladi va tiklash reysini (`Taklif`) yaratadi.
4. **AI dispetcher** paneliga qaytib tiklash reysini tasdiqlang — jabrlangan xonadonlarga avtomatik bildirishnoma yuborilganini **Aholi** panelida ko‘rsating.

### 2:20 – 3:00 | Iqtisodiy samaradorlik, prognoz va xarita
1. Chap menyudan **«AI simulyator»** sahifasini oching: an’anaviy va OlibKet AI marshrutlash **aynan teng xizmat qamrovida** (bir xil xonadon va kg) yonma-yon taqqoslanadi — reyslar soni, masofa, yoqilg‘i, xarajat va CO2 farqini slayder bilan jonli o‘zgartirib ko‘rsating.
2. Qisqacha **«To‘planish prognozi»** (24/48/72 soat) va **«Mahalla xaritasi»** (interaktiv Leaflet issiqlik xaritasi) orqali tizimning tuman va hududiy miqyosga tayyorligini yakunlang.

# Interaktiv test platformasi (lokal)

Asosiy kompyuterda ishga tushadi, o'quvchilar brauzer orqali qo'shiladi. Dars o'tkazish uchun internet kerak emas (faqat AI funksiyalari uchun kerak).

Ustozlar uchun batafsil qo'llanma: [USTOZLAR-UCHUN-YORIQNOMA.md](USTOZLAR-UCHUN-YORIQNOMA.md).

## O'rnatish (bir marta)
1. Asosiy kompyuterga Node.js o'rnating (22.13 yoki undan yangi LTS versiya). Tashqi kutubxonalar kerak emas.
2. Shu papkani asosiy kompyuterga ko'chiring.

## Ishga tushirish
- Windows: `start.bat` faylini ikki marta bosing.
- Boshqa tizimlar: `node server.js`

Oynada ikkita manzil chiqadi:
- Ustoz paneli: `http://localhost:3000/teacher`
- O'quvchilar uchun: `http://192.168.x.x:3000` (asosiy kompyuterning tarmoqdagi manzili)

Birinchi ishga tushirishda Windows firewall ruxsat so'rasa, "Allow" bosing — aks holda boshqa kompyuterlar ulana olmaydi.

## Sozlamalar — `config.json`
- `teacherPassword` — **administrator** paroli (login: `admin`; boshlang'ich: `ustoz123`, albatta o'zgartiring). Boshqa ustozlarni administrator panelning "Ustozlar" bo'limida yaratadi — ularning parollari bazada (scrypt xeshi) saqlanadi.
- `port` — port (boshlang'ich: 3000)
- `maxStudents` — bitta sessiyadagi o'quvchilar chegarasi
- `geminiApiKey` — AI uchun Gemini kaliti (bepul, aistudio.google.com). Bo'sh qolsa AI tugmalari "kalit sozlanmagan" deydi.
- `anthropicApiKey`, `aiModel` — Gemini o'rniga Claude ishlatish uchun (ixtiyoriy, pullik)

> Papkani boshqa kompyuterga yoki boshqa odamga nusxalab berishdan oldin `config.json`dagi API kalitlarini o'chiring — aks holda sizning kalitingiz ham birga ketadi.

## Imkoniyatlar
- **13 xil savol turi, fanlarga mos** (Najot Ta'lim: matematika, informatika, ingliz tili, ona tili):
  - umumiy: variantli (bir/ko'p javobli), to'g'ri/noto'g'ri, qisqa javob, tartiblash, juftlash, so'rov;
  - matematika: masala yechish (yechim yo'li + son javob ± aniqlik), formula;
  - til: bo'sh joylarni to'ldirish (`[[javob]]`, `[[a/b]]`, `[[*to'g'ri|xato]]`, qisman ball), xatoni to'g'irlash, xatoni topish, ochiq javob (insho/writing);
  - informatika: kod yozish (kod muharriri), savol matnida ```` ``` ```` kod bloklari ("kod nima chiqaradi?").
  - **O'qish matni (reading)** — keyingi savollar yonida ko'rinadi. Savollar orasida slaydlar.
- **Ochiq javob va kod** avtomatik tekshirilmaydi: hisobotda ustoz ball/izoh qo'yadi yoki "AI bilan baholash" (Gemini/Claude). Kod xavfsizlik uchun ishga tushirilmaydi. Yangi turlar mantig'i — `kinds.js`.
- **Testlarda fan** maydoni: AI fanga mos turlarni tuzadi, bosh sahifada testlar fan papkalarida (papka ichida qidiruv).
- **Qog'oz testdagidek formatlar:** qutidan sudrab qo'yish (`cloze` + `bank`), so'zlardan gap tuzish (`words`, bitta so'z joyi xato — yarim ball), savol ustida bo'lim sarlavhasi (`head`), imtihonda reading savollari bitta sahifada (`answers` massivi bilan birga yuboriladi), test sozlamasi `keepOrder` (savollar tartibi o'zgarmaydi). Drag & drop sichqoncha va barmoq bilan ishlaydi (pointer events), bosish ham mumkin.
- **Excel import:** "Sarlavha" ustuni; qator turlari "sudrash", "gap tuzish", "sozlama"; "o'qish matni" qatori (reading matni chapda, savollar o'ngda; nechta savolga tegishli ekani ko'rsatiladi) va ixtiyoriy "Aralashtirish" ustuni.
- **Test tuzish usullari:** qo'lda, Excel/CSV import (namuna shablon bilan), PDF'dan slaydlar, AI — mavzudan yoki PDF'dan savollar.
- **Ikki rejim:**
  - *Jonli dars* — ustoz har savolni boshqaradi, tez javob uchun ko'proq ball, reyting. 4 ta o'yin turi va fon musiqasi bor (pastda).
  - *Imtihon* — har kim o'z tezligida, belgilangan vaqt ichida; tartib aralashtiriladi (variantli savollarda "aralashtirmaslik" belgisi bilan variantlar asl tartibda, a) b) c) harflari bilan chiqadi), oynadan chiqish qayd etiladi. Slaydlar va so'rov savollari imtihonda ko'rsatilmaydi.
- **O'yin turlari (jonli dars):**
  - Klassik: reyting va o'rinlar o'zgarishi.
  - Jamoalar bellashuvi: 2–4 jamoa, jamoa bali o'rtacha ball bo'yicha.
  - Raketa poygasi.
  - Xazina ovi: to'g'ri javobdan keyin sandiq — tilla, x2, o'g'irlash va hokazo.
  - Barcha o'yinlarda 🔥 seriya va yakunda g'oliblar shohsupasi.
  - Mantiq `games.js`da. Hisobotdagi ball o'yinga bog'liq emas; imtihonda o'yin yo'q.
- **Fon musiqasi (jonli dars, ustoz ekrani):**
  - Brauzerda sintez qilinadi (`public/music.js`, Web Audio) — fayl, internet va litsenziya kerak emas.
  - Kayfiyat dars qismiga qarab o'zgaradi: kutish, slayd, savol (oxirida tezlashadi), natija, yakun.
  - Chap pastdagi 🎵 panelida yoqish/o'chirish va ovoz balandligi.
  - `music/` papkasiga mp3/ogg/m4a/wav qo'yilsa, "Mening musiqam" tanlovi chiqadi.
  - Imtihonda musiqa yo'q.
- **Ko'p ustoz:** har bir ustozning o'z logini; ustoz faqat o'z testlari, sessiyalari va hisobotlarini ko'radi, administrator — hammasini. Ustoz o'chirilsa, uning ma'lumotlari administratorga o'tadi. Eski (yangilanishdan oldingi) ma'lumotlar administratorga tegishli.
- **Qo'shilish:** 6 xonali kod, QR kod yoki tayyor havola. Ustoz o'quvchini sessiyadan chiqarishi mumkin (javoblari o'chadi, shu ism bilan qayta kira olmaydi).
- **Hisobotni o'chirish:** tugagan sessiya javoblari bilan birga o'chiriladi.
- **Test himoyasi (o'quvchi sahifasi):** majburiy to'liq ekran (chiqilsa savollar yopiladi), nusxalash/qo'yish/o'ng tugma/belgilash va Ctrl+C/V/X/A/P/S/U, F12 bloklangan, sahifaga aralashgan brauzer kengaytmalari aniqlanadi. Har bir qoidabuzarlik turi (`blur`, `fs`, `copy`, `keys`, `ext`) `participants.viol` ustunida saqlanadi va ustoz paneli, hisobot, CSV, Excel'da ko'rinadi.
  - Kengaytmalarni **to'liq bloklash** faqat kompyuter darajasida mumkin: maktab kompyuterlarida Chrome/Edge siyosati `ExtensionInstallBlocklist = *` (Group Policy) yoki Safe Exam Browser kabi imtihon brauzeri.
- **Hisobot:** ekranda tahlil va o'quvchi kartalari, Excel (4 varaq), CSV, chop etish.
- **Ishonchlilik:** server qayta yonganda tugamagan dars/imtihon tiklanadi, ustoz qayta parol kiritmaydi (30 kun).

## Markaziy server (VPS) bilan ishlash
- Rejimlar (`config.json`): `"central": true` — markaziy server; `"centralUrl"` + `"deviceKey"` — sinfxona kompyuteri (lokal); ikkalasi yo'q — mustaqil.
- Lokal server testlar va ustozlarni markazdan oladi (testlar lokalda faqat o'qish uchun), imtihon natijalarini markazga yuboradi (internet bo'lmasa — navbatda kutadi). Baholash markazda.
- Mantiq — `sync.js`. O'rnatish va ulash: [MARKAZIY-SERVER.md](MARKAZIY-SERVER.md).

## Dizayn (Najot Ta'lim maktabi)
- Ranglar: bordo `#8c1d40` va oltin `#fec064` (`public/style.css` boshidagi `:root`).
- Logo: `public/najot-logo.png`; brauzer belgisi `public/favicon.png` (64 px) va `public/najot-icon-180.png` (telefon) — logodagi belgidan yasalgan.
- Shrift: Inter (`public/fonts/`, SIL Open Font License — `OFL-Inter.txt`), platformaning o'zida — internet kerak emas.
- Shrift va rasmlar brauzerda 7 kun keshlanadi: logoni almashtirsangiz, o'quvchilar Ctrl+F5 bosishi kerak bo'lishi mumkin.

## Ma'lumotlar
- `data/platform.db` — testlar, sessiyalar, javoblar.
- `data/uploads` — rasmlar. Hech bir test yoki hisobotda ishlatilmayotgan, 1 kundan eski rasmlar avtomatik o'chiriladi.
- `data/backups` — har 2 soatda va har dars tugaganda avtomatik zaxira (oxirgi 30 tasi saqlanadi).

Zaxira uchun `data` papkasini nusxalab qo'yish kifoya.

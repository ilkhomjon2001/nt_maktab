# Interaktiv test platformasi — ustozlar uchun yo'riqnoma
### Najot ta'lim maktabi

Bu platforma internetga bog'liq emas: asosiy kompyuterda ishga tushadi, o'quvchilar sinf tarmog'i orqali qo'shiladi. Internet faqat AI yordamida savol yaratish uchun kerak (6-bo'lim).

---

## 1. Ishga tushirish (asosiy kompyuterda)

1. Platforma papkasini oching va **`start.bat`** faylini ikki marta bosing.
2. Qora oyna ochiladi va brauzerda ustoz paneli chiqadi.
3. Agar Windows firewall ruxsat so'rasa — **Allow** bosing (boshqa kompyuterlar ulanishi uchun shart).

Oynada ikki manzil ko'rinadi:
- **Ustoz paneli:** `http://localhost:3000/teacher`
- **O'quvchilar uchun:** `http://192.168.x.x:3000`

### Kirish
Har bir ustozning **o'z logini va paroli** bor — ularni administrator (o'quv bo'limi) beradi. Ustoz panelida login va parolni yozib, **Kirish**ni bosing. Bir marta kirgach, 30 kun davomida qayta so'ralmaydi.

- Har bir ustoz **faqat o'z testlari, darslari va hisobotlarini** ko'radi.
- Parolni o'zgartirish: tepadagi **"🔑 Parolni o'zgartirish"** tugmasi.
- Boshqa ustoz shu kompyuterdan foydalanishidan oldin tepadagi **"Chiqish"** tugmasini bosing.
- Parolni unutsangiz — administratorga murojaat qiling, u yangisini beradi.

> Platforma faqat qora oyna ochiq turgan paytda ishlaydi. Darsdan keyin oynani yopsangiz, to'xtaydi.

---

## 2. Test yoki dars tuzish

**"+ Yangi test"** tugmasini bosing.

- **Test nomini** yozing va **Fan**ni tanlang (Matematika, Informatika, Ingliz tili, Ona tili). Fan AI'ga mos savol turlarini tanlashga yordam beradi va bosh sahifada test shu fan **papkasiga** tushadi. Bosh sahifada fan papkalari (💻 Informatika, 🔤 Ingliz tili…) turadi. Papkani bosing — ichidagi testlar ochiladi, ko'p bo'lsa **🔍 Qidirish** maydoni bilan toping (masalan: "7-sinf", "Variant A"). **← Papkalar** — orqaga. Fan tanlanmagan testlar "🗂 Fani tanlanmagan" papkasida turadi.
- Har bir savol uchun **savol turini** tanlang.

**Umumiy turlar:**
  - **Variantli** — bitta yoki bir nechta to'g'ri javob
  - **To'g'ri/Noto'g'ri**
  - **Qisqa javob** — o'quvchi bir-ikki so'z yoki son yozadi
  - **Tartiblash**, **Juftlash**
  - **So'rov** — to'g'ri javobsiz, fikr yig'ish uchun

**Matematika:**
  - **Masala yechish** — o'quvchi yechim yo'lini (majburiy qilish mumkin) va yakuniy javobni yozadi. Javob son bo'lsa, **aniqlik (±)** beriladi: 12.56 ± 0.05 → 12.51 dan 12.61 gacha to'g'ri. Yechim yo'li hisobotda ko'rinadi.
  - **Formula** — maxsus formula klaviaturasi bilan.

**Ingliz tili va ona tili** (informatikada ham ishlatiladi):
  - **Bo'sh joylarni to'ldirish** — matn ichida bir nechta bo'sh joy. Matnda bo'sh joyni ikki kvadrat qavsga oling:
    - `I [[went]] to school.` — o'quvchi o'zi yozadi
    - `[[is/'s]]` — bir nechta to'g'ri javob
    - `She [[*is|are|am]] my sister.` — o'quvchi ro'yxatdan tanlaydi (* — to'g'ri javob)
    - Har bir bo'sh joy uchun ball ulushi beriladi (5 tadan 3 tasi to'g'ri — ballning 60%).
  - **Xatoni to'g'irlash** (correct the mistake) — xato jumla yoki kod beriladi, o'quvchi uni to'g'rilab yozadi. Katta-kichik harf va oxirgi nuqta farq qilmaydi.
  - **Xatoni topish** (find the error) — jumladagi xato so'zni o'quvchi bosib belgilaydi. Muharrirda jumlani yozing va xato so'zni bosib yashil qiling.
  - **Ochiq javob** — insho, writing, tarjima, fikr bildirish. Avtomatik tekshirilmaydi (4-bo'limga qarang).

**Informatika:**
  - **Kod yozish** — o'quvchi kod muharririda dastur yozadi (Tab tugmasi va avtomatik chekinish bor). Tilni tanlang (Python, C++, Java, Pascal…), xohlasangiz boshlang'ich kod va namunaviy yechim yozing. Kod ishga tushirilmaydi — hisobotda o'zingiz yoki AI baholaydi.
  - **"Kod nima chiqaradi?"** — **Qisqa javob** turini tanlang va savol matniga kodni uchta ` belgisi orasida yozing:
    ````
    Natija nima?
    ```python
    print(2 ** 3)
    ```
    ````
  - **Kodni to'ldirish** — **Bo'sh joylarni to'ldirish** turi: `for i in [[range]](10):`
  - **Xatoli kodni tuzatish** — **Xatoni to'g'irlash** turi.

- **"+ O'qish matni"** (reading) — matn qo'shing, undan keyingi savollarni yozing. O'quvchi ekranida matn savollar bilan **yonma-yon** ko'rinib turadi (keyingi slayd yoki keyingi matngacha). Jonli darsda avval matnning o'zi ko'rsatiladi.
- Har bir savolga **vaqt** va **ball** belgilang (kod va insho uchun 60 daqiqagacha).
- Savol yoki slaydga **🖼 Rasm qo'shish** mumkin.
- **Formula** uchun: matnda `$` belgilari orasiga yozing (`$x^2$`), yoki formula klaviaturasini oching.
- **Izoh** — javoblar ochilganda o'quvchiga ko'rsatiladigan tushuntirish (ixtiyoriy).
- **"+ Slayd"** — savollar orasiga tushuntirish slaydlarini qo'shish mumkin.

**"+ Savol ▾"** tugmasi bosilganda ikki tanlov chiqadi:
- **✍ Qo'lda yozish** — bo'sh savol qo'shiladi, o'zingiz to'ldirasiz.
- **✨ AI bilan yaratish** — mavzu, savollar soni va sinfni yozasiz; AI savollarni tuzib, **shu testning oxiriga** qo'shadi (10–30 soniya, internet kerak). Testdagi bor savollar AI'ga ko'rsatiladi, u ularni takrorlamaydi. Qo'shilgan savollarni tekshirib, **Saqlash**ni bosing.

**Excel'dan import:** savollarni Excel'da tayyorlab, bir martada yuklash mumkin. **"↓ Namuna shablon"**ni yuklab oling, to'ldiring va **"↑ Excel / CSV"** bilan yuklang.

**PDF'dan slayd:** **"📄 PDF'dan slayd"** tugmasi tayyor taqdimotni (PDF) slaydlarga aylantiradi. Keyin oralariga savol qo'shib, **Saqlash**ni bosing. Internet kerak emas.

---

## 3. Darsni o'tkazish

### Testni boshlamasdan ko'rish
Test kartasidagi **"👁 Ko'rish"** tugmasi testni yangi oynada **o'quvchi ko'radigan ko'rinishda** ochadi. Sessiya boshlanmaydi, hech narsa saqlanmaydi.
- Yuqoridagi panel: **← / →** va ro'yxat orqali istalgan savolga o'tish mumkin (reading matni bilan savollar bitta sahifada).
- Javob berib **"Tekshirish"** — ball va to'g'ri javob ko'rinadi; **"Qayta urinish"** — qaytadan.
- **"To'g'ri javobni ko'rsatish"** — javob bermasdan kalitni ko'rish. Ochiq javob va kod savollarida namunaviy javob / baholash mezoni chiqadi.
- Imtihonda savollar va variantlar har bir o'quvchida boshqa tartibda chiqadi.

**Darsni o'tkazishning ikki rejimi bor:**

### Jonli dars
1. Test yonida **"Jonli dars"** tugmasini bosing va **o'yin turini** tanlang (pastda batafsil).
2. Ekranda 6 xonali **kod** va **QR kod** chiqadi.
3. O'quvchilar uchta usulda qo'shiladi:
   - Manzilni ochib, **kodni** yozadi
   - **QR kodni** skanerlaydi
   - **Tayyor havolani** ochadi
4. Hamma qo'shilgach, **"Boshlash"** bosing.
5. Har savolda **"Javoblarni ko'rsatish"** → **"Keyingi"** bilan boshqaring. Hamma javob bersa yoki vaqt tugasa, javoblar o'zi ochiladi.

### O'yin turlari (faqat jonli darsda)
"Jonli dars" bosilganda o'yin turi so'raladi. Platforma oxirgi tanlovingizni eslab qoladi.

| O'yin | Qanday o'ynaladi |
|---|---|
| 🏆 **Klassik** | Tez va to'g'ri javob — ko'proq ball. Har savoldan keyin top-5 reyting va kim necha o'ringa ko'tarilgani (▲▼). |
| 👥 **Jamoalar bellashuvi** | O'quvchilar qo'shilishi bilan 2–4 jamoaga (Bordo, Oltin, Moviy, Yashil) teng bo'linadi. Jamoa bali — a'zolarning **o'rtacha** bali, shuning uchun kam a'zoli jamoa ham teng kurashadi. |
| 🚀 **Raketa poygasi** | Har bir o'quvchining raketasi ballga qarab marraga yaqinlashadi. Natija ochilganda raketalar ekranda "uchadi". |
| 💰 **Xazina ovi** | To'g'ri javob bergan o'quvchi 3 ta sandiqdan birini ochadi: tilla, "x2", boshqa o'quvchidan tilla "o'g'irlash", katta xazina yoki bo'sh sandiq. G'olib — eng ko'p tilla yig'gan. Sandiq tanlamagan o'quvchinikini keyingi savolga o'tganda platforma o'zi ochadi. |

- Barcha o'yinlarda **🔥 ketma-ket to'g'ri javoblar** (seriya) ko'rsatiladi.
- Oxirida **g'oliblar shohsupasi** (1–2–3-o'rin) chiqadi.
- **Hisobotdagi ball o'yinga bog'liq emas.** O'yin faqat sinfdagi bellashuv uchun, baholash odatdagidek qoladi.
- Imtihonda o'yin ham, musiqa ham yo'q.

### Fon musiqasi
- Jonli darsda ustoz kompyuteridan (proyektor karnayidan) fon musiqasi chaladi. Kayfiyati darsning qismiga qarab o'zgaradi:
  - kutish (lobby): sokin kuy;
  - slaydlar: past ovozdagi yumshoq kuy;
  - savol: tezkor kuy. Oxirgi 10 soniyada tezlashadi, oxirgi 5 soniyada soat "tiqillaydi";
  - natija va yakun: tantanali kuy.
- O'quvchi qo'shilganda qisqa ovoz chiqadi.
- O'quvchilarning qurilmalarida musiqa chalinmaydi.
- **Boshqarish:** chap pastdagi 🎵 tugmasi musiqani o'chiradi yoki yoqadi, yonidagi surgich ovoz balandligini o'zgartiradi. Sichqonchani o'sha joyga olib boring — panel aniq ko'rinadi. O'yin tanlash oynasida ham "Fon musiqasi" belgisi bor.
- Musiqa platformaning o'zida yaratiladi, shuning uchun internet kerak emas.
- **O'z musiqangiz:** platforma papkasidagi `music` papkasiga mp3 (yoki ogg, m4a, wav) fayllarni qo'ying. Shundan keyin musiqa panelida "Mening musiqam" tanlovi paydo bo'ladi. Fayllar navbat bilan chalinadi. Mualliflik huquqi bilan himoyalangan musiqani faqat ruxsat bo'lsa ishlating.

### O'quvchini sessiyadan chiqarish
Sessiya davomida (jonli dars yoki imtihon) har bir o'quvchi ismi yonida **×** tugmasi bor. Masalan, begona kishi qo'shilsa yoki o'quvchi ikki marta kirib qolsa:
- **×** ni bosing va tasdiqlang — o'quvchi ekranida *"Ustoz sizni sessiyadan chiqardi"* chiqadi.
- Uning javoblari o'chiriladi va hisobotga kirmaydi.
- U **shu ism bilan qayta kira olmaydi**.
- Qolgan hamma javob bergan bo'lsa, savol odatdagidek o'zi ochiladi (imtihonda — hamma tugatgan bo'lsa, imtihon yakunlanadi).

### Faol sessiyani tugatish
Bosh sahifadagi har bir **Faol dars / Faol imtihon** kartasida **"⏹ Tugatish"** tugmasi bor (egasi va administrator uchun).
- O'quvchi qo'shilmagan sessiya bekor qilinadi — bo'sh hisobot saqlanmaydi. Dars ekranidagi lobbida ham **"Bekor qilish"** tugmasi bor.
- O'quvchisi bor sessiya tugatiladi va natijalar hisobotga saqlanadi.
- 3 soatdan beri o'quvchisiz turgan sessiyalar avtomatik yopiladi.
- **Unutilgan dars:** o'quvchilari bor, lekin **2 soat** hech qanday harakat bo'lmagan dars (ustoz "Tugatish"ni bosmay chiqib ketgan) o'zi tugatiladi — natijalar hisobotga saqlanadi va markazga yuboriladi. Davom etayotgan imtihon vaqti tugaganda yopiladi.
- Dasturni **yangilashga** faqat o'quvchilar qatnashayotgan dars/imtihon to'sqinlik qiladi; bo'sh sessiyalar yangilashdan oldin o'zi tozalanadi.

### Imtihon
1. Test yonida **"Imtihon"** tugmasini bosing, **davomiylikni** (daqiqada) kiriting.
2. O'quvchilar qo'shilgach, **"Boshlash"** bosing.
3. Har o'quvchi o'z tezligida ishlaydi. Vaqt tugaganda yoki hamma yakunlaganda imtihon o'zi tugaydi.

> **Diqqat:** imtihon rejimida **slaydlar va so'rov savollari ko'rsatilmaydi** — faqat baholanadigan savollar chiqadi. Slaydli darslar uchun "Jonli dars" rejimidan foydalaning.

**Adolat uchun:** savollar va variantlar har o'quvchida boshqa tartibda chiqadi, to'g'ri javob imtihon tugaguncha ko'rsatilmaydi.

**Variantlarni aralashtirmaslik:** qog'oz testdagidek variantlar asl tartibda, **a) b) c)** harflari bilan chiqishi kerak bo'lsa, testni **Tahrirlash**da yuqoridagi "Barcha variantli savollarda variantlarni aralashtirmaslik" belgisini qo'ying (yoki faqat kerakli savollarda). Excel'da buning uchun "Aralashtirish" ustuniga "yo'q" yoziladi. Bu belgi jonli darsda ham ishlaydi. Savollar tartibini ham saqlash uchun Tahrirlashdagi "Imtihonda savollar tartibini aralashtirmaslik" belgisini qo'ying (Excel'da — "sozlama" qatori).

**Qog'oz testdagidek savollar (ingliz tili va boshqalar):**
- **Qutidan sudrash (Box):** bir nechta gapli matn, bo'sh joylar [[javob]] bilan, ustiga quti so'zlari (ortiqcha so'z ham). O'quvchi so'zlarni bo'sh joylarga sudrab qo'yadi yoki bosadi. Har bir bo'sh joy teng ball ulushi. Tahrirlashda "Bo'sh joylarni to'ldirish" turida "Quti" maydonini to'ldiring.
- **So'zlardan gap tuzish:** so'z bloklarini sudrab to'g'ri tartibga qo'yadi (bloklar o'rnini almashtirish mumkin). To'g'ri gap — to'liq ball, bitta so'z joyi xato — yarim ball.
- **Bo'lim sarlavhasi:** har bir savolga ko'rsatma yozish mumkin (masalan "Grammar. Read and circle the correct answer."). U savol ustida kichik kulrang shriftda, savolning o'zi esa katta chiqadi.
- **Reading imtihonda bitta sahifada:** o'qish matniga tegishli barcha savollar matn yonida bitta sahifada chiqadi va bitta tugma bilan tasdiqlanadi.
- Imtihonda savol oynasi ekran bo'ylab keng ochiladi.

### 🌐 Online topshiriq (istalgan qurilmadan, o'quvchiga qulay vaqtda)
Uyda yoki boshqa joyda — o'z telefoni yoki kompyuteridan topshiradigan o'quvchilar uchun. Faqat **markaziy serverda** (internet orqali kiriladigan manzilda) ishlaydi; sinfxona kompyuterlaridagi jonli dars va imtihonlar odatdagidek ishlayveradi.
1. Markaziy serverda test yonidagi **"🌐 Online"** tugmasini bosing.
2. **Har bir o'quvchiga vaqt** (daqiqa) va **havola qachongacha ochiq**ligini (eng ko'pi 14 kun) tanlang → **"Havola yaratish"**.
3. Chiqqan **havolani** (yoki QR kodni) o'quvchilarga yuboring — Telegram, guruh chat va h.k. O'quvchi havolani ochib, faqat ismini yozadi.
4. Har bir o'quvchining vaqti **u kirgan paytdan** boshlanadi. Tugatsa yoki vaqti tugasa — "Javoblaringiz qabul qilindi" chiqadi, sahifani yopishi mumkin.
5. Ustoz kutib o'tirishi shart emas: sahifani yopsangiz ham topshiriq serverda ishlayveradi. Bosh sahifadagi **"🌐 Online topshiriq"** kartasidan kim kirgani, kim yakunlagani ko'rinadi.
6. Belgilangan vaqtda topshiriq **o'zi yopiladi**, hisobot tayyor bo'ladi va ochiq javoblarni AI baholaydi. Oldinroq yopish uchun — **"Sessiyani tugatish"**.

Imtihondagi kabi savollar aralashtiriladi, slaydlar va so'rovnomalar ko'rsatilmaydi, test himoyasi ishlaydi.

> Markazda boshlangan **jonli dars va imtihon** havolasi ham endi internet manzili bilan chiqadi — o'quvchilar uydan ham qo'shila oladi (bu holda hamma bir vaqtda ishlaydi, ustoz "Boshlash"ni bosadi).

### 🌙 Tungi rejim
Har bir sahifaning yuqori o'ng burchagidagi **🌙** tugmasi qorong'i ko'rinishni yoqadi (**☀️** — qaytaradi). Tanlov shu qurilmada eslab qolinadi. Hech narsa tanlanmagan bo'lsa, qurilma (Windows, telefon) sozlamasiga qarab o'zi tanlanadi. O'quvchilar ham o'z qurilmasida yoqishi mumkin — bu test himoyasiga ta'sir qilmaydi.

### Test himoyasi (ikkala rejimda ham)
O'quvchi qo'shilgan paytdan test tugaguncha:
- **To'liq ekran** — "Qo'shilish" bosilganda sahifa to'liq ekranga o'tadi. O'quvchi chiqib ketsa, savollar yopiladi va **"To'liq ekranga o'tish"** tugmasini bosmaguncha davom eta olmaydi.
- **Nusxalash, qo'yish, kesish** (Ctrl+C / V / X), sichqonchaning o'ng tugmasi, matnni belgilash, chop etish (Ctrl+P), F12 va boshqa taqiqlangan tugmalar ishlamaydi.
- **Brauzer kengaytmalari** (Grammarly, tarjimon, AI yordamchilar) sahifaga aralashsa, o'quvchi ekranida qizil ogohlantirish chiqadi va bu sizga yuboriladi.
- **Oynadan chiqish** (boshqa dastur yoki yorliqqa o'tish) qayd etiladi.

Ustoz panelidagi **"Qoidabuzarlik"** ustunida har o'quvchining jami soni va turlari ko'rinadi: *oyna, ekran, nusxa, tugma, kengaytma*. Kengaytma aniqlansa, belgi qizil bo'ladi va hisobot xulosasida alohida ko'rsatiladi. Excel hisobotda ham ("Info" ustuni) yoziladi.

> **Cheklovlar:** veb-sahifa kengaytmalarni o'chira olmaydi — faqat sahifaga aralashganini aniqlaydi. Sahifaga tegmaydigan kengaytmalar va telefonda boshqa qurilma bilan rasmga olish aniqlanmaydi. **iPhone**'da to'liq ekran rejimi mavjud emas, u yerda faqat qolgan himoyalar ishlaydi. Shuning uchun ustoz nazorati baribir kerak.

---

## Test bazasi (2-chorak)
Baza — bitta sinf va bitta fan uchun savollar to'plami (odatda 100 ta). Imtihon boshlanganda har bir o'quvchiga shu bazadan **25 ta tasodifiy savol** tushadi.
1. Bosh sahifada **📚 Test bazasi → + Yangi baza**: fan, sinf va har bir o'quvchiga nechta savol tushishini tanlang.
2. Savollarni Excel fayldan yuklang (bir nechta fayl mumkin), mavjud testlardan oling yoki keyin «Tahrirlash» orqali qo'lda / AI bilan qo'shing. Bir xil savol ikki marta kirmaydi.
3. Kerakli sinf kartasida **Imtihon** tugmasini bosing. Kod, QR va havola oldingidek.
- Hammaga turlari va ballari bir xil nisbatda tushadi (masalan, 20 ta variantli + 5 ta yozma), faqat savollarning o'zi har xil.
- O'qish matni savollari bo'linmaydi — matn o'z savollari bilan butunligicha tushadi.
- **Jonli darsda** hamma bitta savolni ko'radi: bazadan 25 tasi bir marta tanlanadi.
- Hisobotda har bir o'quvchining foizi faqat o'ziga tushgan savollardan hisoblanadi; Excel'da «—» — bu savol unga tushmagan.

## Davrlar
«O'tkazilgan sessiyalar» ustidagi tugmalar: **2-chorak**, **Noyabr**, **Hammasi**. Zip yuklashda ham davr tanlanadi. Yangi davrni administrator «🗓 Joriy davr» tugmasi bilan belgilaydi (masalan, 3-chorak).

## Kalitni tekshirish (ingliz tili)
Hisobotdagi **🔎 Kalitni tekshirish** bo'limi kalitdan farq qilgani uchun «noto'g'ri» bo'lgan, lekin aslida to'g'ri bo'lishi mumkin bo'lgan javoblarni ko'rsatadi. 2-chorakdan boshlab ingliz tili natijalarida o'zi ishlaydi; boshqa hisobotlarda «Tekshirish» tugmasini bosing.
- **Qabul qilish** — shu javobni yozgan hamma o'quvchiga ball beriladi; yozma javob testning kalitiga ham qo'shiladi.
- **Rad etish** — hech narsa o'zgarmaydi. Ball faqat ustoz qabul qilganda o'zgaradi.


## Aniqlik tartibi (2-chorakdan boshlab)

1. **Imtihondan oldin** — test yoki baza yonidagi **«🛡 Kalitni tekshirish»** ni bosing. AI savollarni kalitsiz yechadi va kalit bilan solishtiradi. Farq chiqqan savollarda: yetishmagan javobni kalitga qo'shing, testni tahrirlang yoki «Kalit to'g'ri» deb tasdiqlang. Rasmli va AI tekshira olmaydigan savollarni o'zingiz ko'rib tasdiqlaysiz. Savol o'zgartirilsa, u qayta tekshiriladi.
2. **Imtihondan keyin** — hisobot avval **«⏳ Dastlabki»** bo'lib turadi. Ochiq javoblar baholanib, kalit tekshiruvi o'tib, shubhali javoblarning hammasiga qaror berilgach **«✔ Yakuniy»** bo'ladi. Ota-onalarga va umumiy hisobotga faqat yakuniy natijani bering.
3. «AI ham noto'g'ri deb topgan javoblar» ro'yxatini ham bir ko'zdan kechiring: kerak bo'lsa, javobni shu yerning o'zida qabul qilish mumkin.

## Ingliz tili imtihoni (IELTS uslubi)

Fani **ingliz tili** bo'lgan test imtihon yoki online topshiriq sifatida ochilsa, o'quvchi ekrani IELTS uslubida bo'ladi:
- O'qish matni chapda, savollar o'ngda. Matn va savollar orasidagi chegarani surib, kengligini o'zgartirish mumkin.
- Pastda bo'limlar (Part 1, Part 2 …) va savol raqamlari turadi. Javob berilgan raqam rangli bo'ladi. O'quvchi istalgan savolga o'tadi va javobini vaqt tugaguncha o'zgartira oladi.
- Javoblar har soniyada serverga saqlanadi: sahifa yangilansa yoki kompyuter o'chib qolsa ham yo'qolmaydi.
- Oxirida o'quvchi **«Topshirish»** ni bosadi; javobsiz qolgan savollar soni ko'rsatiladi. Bosmasa, vaqt tugaganda saqlangan javoblari o'zi topshiriladi.
- Savollar testdagi tartibda chiqadi (Questions 1–6, 7–8 …). Variantlar ham asl tartibda: ko'chirishning oldini olish uchun o'quvchilarni oralatib o'tqazing.
- Boshqa fanlar avvalgidek ishlaydi.

Excel'dagi yangi savol turlari («Savol turi» ustuni):
| Tur | To'g'ri javob ustuni |
|---|---|
| `true/false/not given` | TRUE, FALSE yoki NOT GIVEN (T, F, NG ham bo'ladi) |
| `yes/no/not given` | YES, NO yoki NOT GIVEN |
| `word formation` | to'g'ri shakl (happiness). O'zak so'z — Variant 1 ustunida (HAPPY) yoki gap oxirida qavsda. Gapdagi bo'sh joy: `______` |
| `choose two` | harflar: A, C. Har bir to'g'ri harf alohida ball; o'quvchi ortiqcha belgilay olmaydi. Ball — jami (masalan 2) |
| `matching` | ro'yxatdagi to'g'ri band (iii yoki B). O'quvchi ochiladigan ro'yxatdan tanlaydi. Ro'yxatning to'liq matnini «Sarlavha» ustuniga yozing |
| `summary` | (ustun bo'sh) Savol — matn, bo'sh joylarda kalit: `[[D]]` yoki `[[heat balance]]`; Variant 1, 2, 3 … — so'zlar ro'yxati (A, B, C …). O'quvchi har bir bo'sh joyda «Select A–G» dan tanlaydi |
| `notes completion` | (ustun bo'sh) Savol — matn, bo'sh joylarda javob: `[[telescope]]`, bir nechta to'g'ri shakl `[[optics/light]]`. O'quvchi yozadi |

`summary` va `notes completion` da har bir bo'sh joy alohida savol raqami oladi (22, 23, 24 …) va ball bo'sh joylarga teng bo'linadi.

Kalitda tushunilmagan javob bo'lsa (masalan «maybe» yoki variantlarda yo'q harf), Excel yuklanmaydi va qaysi qatorda xato borligi aytiladi.

**Savol turi** ustunini qo'lda yozmang — shablonda u ochiladigan ro'yxat (Excel va Google Sheets'da ishlaydi). Noma'lum yoki xato yozilgan tur bo'lsa (masalan «sumary»), fayl yuklanmaydi va to'g'ri nom taklif qilinadi. Yuklangach panelda «4 ta matching, 4 ta true/false/not given …» kabi xulosa chiqadi — sonlarni qog'ozdagi test bilan solishtiring.

## 4. Hisobot
### 📦 Hisobotlarni yo'nalish bo'yicha zip qilish
Bosh sahifadagi "O'tkazilgan sessiyalar" ustidagi **"📦 Zip yuklab olish"** → yo'nalishni (Ingliz tili, Informatika…) va kerak bo'lsa sanalar oralig'ini tanlang → **"Yuklab olish"**. Zip ichida har bir hisobot alohida Excel fayl va **«00 Umumiy jadval»** — barcha hisobotlar ro'yxati: test, ustoz, qayerdan, sana, qatnashchilar, o'zlashtirish foizi. Faqat sizga ko'rinadigan hisobotlar kiradi (administrator — hammasi).

Hisobot yo'nalishi testning fanidan olinadi; fan tanlanmagan bo'lsa — ustozning fanidan yoki test nomidan ("Ingliz tili · …", "…informatika"). Shuning uchun testni tuzishda **Fan**ni tanlab qo'ying.

### 🔗 Hisobotni ulashish (direktor, metodist uchun)
Hisobot sahifasidagi **"🔗 Ulashish"** → muddatni tanlang (1, 7 yoki 30 kun) → **"Havola yaratish"** → havolani nusxalab yuboring (Telegram va h.k.).
- Havolani ochgan kishi hisobotni **kirishsiz** va **faqat ko'rish** uchun ochadi: statistika, xulosalar, savollar, har bir o'quvchi, Excel. Baho o'zgartira olmaydi, boshqa hisobot va testlarni ko'rmaydi.
- Shu oynada faol havolalar ro'yxati bor — keraksizini **"Bekor qilish"** bilan darhol o'chirish mumkin. Muddati tugagan havola o'zi ishlamay qoladi.
- Ulashish markaziy serverda ishlaydi (havola internet orqali ochiladi).

### Natijalar markazga yuborilishi (sinfxona kompyuteri)
Har bir dars va imtihon tugagach natija markaziy serverga **o'zi yuboriladi** — ustoz o'z akkauntida o'tkazgan bo'lsa, markazda ham **shu ustoz nomida** ko'rinadi. Bosh sahifadagi "O'tkazilgan sessiyalar" jadvalidagi **"Markazga"** ustunida holat:
- **✔ markazda** — yuborilgan;
- **⏳ navbatda** — internet paydo bo'lishi bilan yuboriladi;
- **⚠ yuborilmadi** — sababi ostida yozilgan (masalan, internet yo'q);
- **yuborilmagan** — navbatga tushmagan.

Yuborilmaganlar yonida **"📤 Yuborish"** tugmasi, jadval tepasida — **"📤 Hammasini markazga yuborish"**. Natijalar yuborilguncha kompyuterda saqlanib turadi, yo'qolmaydi.


Dars tugagach yoki **"Hisobot"** tugmasi orqali:
- **Umumiy ko'rsatkichlar:** savollar soni (qog'ozdagidek: qutili matndagi har bo'sh joy alohida savol) va jami ball, **o'zlashtirish — ball bo'yicha** (qisman ball, AI va ustoz qo'ygan baholar ham kiradi), yakunlash darajasi, o'rtacha vaqt.
- **O'quvchilar jadvali** qog'ozdagi savol raqamlari bo'yicha (1, 2, … 25): qutili matnning har bir bo'sh joyi alohida ustun.
- **Avtomatik xulosalar:** qaysi savol qiyin bo'ldi, kimga yordam kerak.
- **Savollar bo'yicha tahlil:** har savolga nechta to'g'ri / qisman / xato javob; bo'sh joylar bo'yicha qaysi biri qiyin bo'lgani; eng ko'p uchragan xato javoblar.

### Ochiq javob va kodni baholash
Ochiq javob va kod yozish savollari avtomatik tekshirilmaydi — hisobotda **"Baholanmagan javoblar"** soni chiqadi va **"Ochiq javoblar va kodlarni baholash"** bo'limi paydo bo'ladi:
- Har bir o'quvchi javobi yonida **ball** (0 dan maksimal ballgacha) va **izoh** yozib, **Saqlash**ni bosing.
- Yoki **"✨ AI bilan baholash"** — AI namunaviy javob / mezon asosida har bir javobga ball va qisqa izoh qo'yadi (internet kerak). Keyin istalgan bahoni o'zgartirishingiz mumkin; siz qo'ygan baho AI tomonidan qayta o'zgartirilmaydi.
- **"✨ Hammasini AI bilan baholash"** — barcha baholanmagan javoblarni birdaniga baholab saqlaydi. Sahifadan chiqib ketsangiz ham server davom ettiradi.
- **Avtomatik AI baholash:** natijalar kelishi (imtihon tugashi yoki sinfxona kompyuteridan yuborilishi) bilan AI ochiq javoblarni o'zi baholaydi. Hisobotlar ro'yxatida "✨ AI baholamoqda", "✨ AI navbatda" yoki "⏳ N ta baholanmagan" ko'rinadi. Administrator bosh sahifadagi **"Avtomatik AI baholash"** katakchasi bilan yoqadi yoki o'chiradi.
- Masala yechish savollarida yechim yo'li ham shu yerda ko'rinadi.

### AI qanday baholaydi (ochiq javob, kod)
- AI har bir javobni **mezon bandlari** bo'yicha baholaydi (masalan: "matndagi to'g'ri ma'lumot = 3, to'liq to'g'ri gap = 2"). Har band uchun ball va o'quvchi javobidan iqtibos bilan sabab izohda ko'rinadi; jami ball — bandlar yig'indisi.
- Oraliq ball faqat mezonda ko'rsatilgan pog'ona uchun yoki band qisman bajarilganda (sababi bilan) qo'yiladi.
- Til bandi qat'iy va hammaga bir xil: grammatik va imlo xatosi — xato; bosh harf (kichik harf bilan boshlash, butunlay katta harflar) va gap oxirida nuqta yo'qligi kechiriladi; mezonda "bitta xato = 1" kabi pog'ona bo'lmasa, band 0. Texnik xatolarni (bo'sh joy, tinish belgisi) dastur o'zi aniqlaydi.
- Javob noto'g'ri bo'lsa (mazmun 0), til bandi ham 0. "them", "it" kabi olmosh bilan ishora — ma'lumot berilmagan hisoblanadi.

### Writing (so'zlardan gap tuzish) — 1 yoki 0
- Gap kalitga mos bo'lsa — darhol to'liq ball.
- Kalitdan boshqa tartibda bo'lsa — AI tekshiradi: gap grammatik jihatdan **to'liq to'g'ri** va mantiqiy bo'lsa (masalan "carrots and onions" o'rniga "onions and carrots") — to'liq ball, bitta xato bo'lsa ham — 0. Qisman ball yo'q (IELTS kabi).
- AI tekshirguncha javob "⏳ baholanmagan" turadi; ustoz istalgan bahoni o'zgartira oladi.

### Istalgan bahoni o'zgartirish
Avtomatik tekshiriladigan savollarda ham (variantli, bo'sh joy, tartiblash va boshqalar) bahoni o'zgartirish mumkin. Masalan, o'quvchi yechimni to'g'ri bajargan, lekin javobni xato yozgan bo'lsa:
- O'quvchi kartasini oching. Kerakli savol ostidagi **"✏ Bahoni o'zgartirish"** ni bosing, yangi ballni va izohni yozib, **Saqlash**ni bosing.
- O'zgartirilgan savolda **"✏ O'zgartirilgan: 3 → 0"** belgisi chiqadi. Sichqonchani ustiga olib borsangiz, kim va qachon o'zgartirgani ko'rinadi.
- Avtomatik, AI yoki boshqa ustoz qo'ygan ball o'zgartirilsa, **administratorga xabar boradi**. Ochiq javobni birinchi marta baholash o'zgarish hisoblanmaydi.
- Baholash markaziy serverda qilinadi. Sinfxona kompyuterida faqat natijalar ko'rinadi.
- Jadvalda belgilar: ✓ to'g'ri, ◐ qisman, ✗ noto'g'ri, ⏳ baholanmagan.
- **O'quvchi kartalari:** har birini bosib, batafsil (har savolga javobi va to'g'ri javob) ko'rish mumkin.
- **↓ Excel hisobot** — to'liq fayl (4 varaq).
- **🖨 Chop etish** — qog'ozga chiqarish.
- **Hisobotni o'chirish** — bosh sahifadagi "O'tkazilgan sessiyalar" ro'yxatida **O'chirish** tugmasi (masalan, sinov uchun o'tkazilgan dars). O'quvchilar javoblari bilan birga butunlay o'chadi, qaytarib bo'lmaydi.

---

## 5. AI yordamida savol yaratish

Asosiy kompyuterda **internet** bo'lsa, sun'iy intellekt savollarni o'zi tuzib beradi. Oynada **Fan**ni tanlang — AI shu fanga mos turlarni aralashtiradi:

| Fan | AI tuzadigan savollar |
|---|---|
| Matematika | masalalar (son javob), variantli, to'g'ri/noto'g'ri, formulali bo'sh joy — formulalar chiroyli ko'rinadi |
| Informatika | "kod nima chiqaradi?", kodni to'ldirish, xatoli kodni tuzatish, kod yozish, nazariya |
| Ingliz tili | reading (matn + savollar), gaps, correct the mistake, find the error, vocabulary, writing — ingliz tilida |
| Ona tili | imlo (bo'sh joy), xato so'zni topish, jumlani to'g'irlash, grammatika, matn tahlili |

- **✨ Mavzudan savol** — fan, mavzu (masalan: *"Present Simple, A2"*), savollar soni va sinfni kiriting. 10–60 soniyada tayyor bo'ladi.
- **✨ PDF'dan savol** — dars materiali (PDF) asosida savol tuzadi. Savollar faqat hujjatdagi mazmunga asoslanadi. 20–60 soniya oladi.
- Tahrirlash oynasida **"+ Savol ▾" → "✨ AI bilan yaratish"** — mavjud testga savol qo'shadi.

Tayyor savollar oddiy test sifatida ochiladi — **albatta ko'zdan kechiring**, kerak bo'lsa tuzating, vaqt/ballni o'zgartiring va **Saqlash**ni bosing. AI ba'zan xato qilishi mumkin.

**Agar "AI kaliti sozlanmagan" desa:** `config.json` faylidagi `geminiApiKey` qatoriga Gemini kalitini yozish kerak (bepul, aistudio.google.com saytidan olinadi). So'ng `start.bat`ni qayta ishga tushiring. Bu ishni o'quv bo'limi bajaradi.

**Agar "kunlik limit tugadi" desa:** bepul rejaning cheklovi — 1–2 daqiqadan keyin qayta urinib ko'ring.

---

## 6. Administrator uchun (o'quv bo'limi)

- **Kirish:** login `admin`, parol — `config.json` faylidagi `teacherPassword` (boshlang'ich `ustoz123` — **albatta o'zgartiring**, so'ng `start.bat`ni qayta ishga tushiring).
- **Ustoz qo'shish:** tepadagi **"👥 Ustozlar"** → ism-familiya, login (lotin harflari) va parol (kamida 6 belgi) → **Qo'shilish**. Login va parolni ustozga bering.
- **Parolni tiklash:** "Ustozlar" sahifasida **"Parolni tiklash"**. Ustoz barcha qurilmalardan chiqariladi va yangi parol bilan kiradi.
- **Ustozni o'chirish:** uning testlari va hisobotlari **yo'qolmaydi** — administratorga o'tadi.
- Administrator **barcha ustozlarning** testlari, darslari va hisobotlarini ko'radi (muallif nomi bilan).
- Platforma yangilanishidan oldin yaratilgan testlar va hisobotlar administratorga tegishli.
- **Testni ustozga biriktirish:** test kartasidagi **"👤 Biriktirish"** tugmasi orqali qilinadi. Bir nechta testni birdan biriktirish uchun ularni katakchalar bilan belgilab, **"Ustozga biriktirish"** ni bosing.
- **Fan bo'yicha guruhlar:** "Ustozlar" sahifasida har bir ustozga **fan (guruh)** tanlanadi.
  - Bir fandagi ustozlar bir-birining testlari, darslari va hisobotlarini ko'radi, imtihon o'tkazadi, ochiq javoblarni birga baholaydi va testlarni tahrirlaydi.
  - Test va hisobotni **o'chirish** — faqat egasi va administrator.
  - Fan tanlanmagan ustoz faqat o'zinikini ko'radi.
  - Ustozning guruhi uning sahifasida yuqorida ko'rinadi, masalan "👥 Ingliz tili guruhi".
- **O'zgartirilgan baholar:** ustozlar avtomatik yoki AI qo'ygan bahoni o'zgartirsa, bosh sahifada **"📝 N ta yangi o'zgartirilgan baho"** xabari chiqadi. **Ko'rish** sahifasida sana, ustoz, test, o'quvchi, savol, eski → yangi ball va izoh ko'rinadi. Tekshirgach, **"Hammasini ko'rildi deb belgilash"** ni bosing.
- Markaziy server ishlatilsa, ustozlar, fanlar va biriktirishlar **markazda** boshqariladi va sinfxona kompyuterlariga avtomatik yetib boradi.

---

## 7. Muhim eslatmalar

- **Ma'lumotlar** `data` papkasida saqlanadi. Zaxira uchun shu papkani (ayniqsa `data/platform.db` va `data/uploads`) vaqti-vaqtida nusxalab qo'ying. Platforma har 2 soatda avtomatik zaxira ham oladi (`data/backups`).
- **Server o'chib qolsa** (masalan, tok o'chsa) — `start.bat`ni qayta ishga tushiring; davom etayotgan dars/imtihon o'z joyidan tiklanadi, o'quvchilar avtomatik qaytadi.
- **Shaxsiy noutbuklar** sinf Wi-Fi'siga ulanib, o'sha manzilni ochadi.
- Bir vaqtda **50 tagacha o'quvchi** qatnashishi mumkin.
- Hech bir testda ishlatilmayotgan eski rasmlar avtomatik o'chiriladi.

---

*Savol yoki taklif bo'lsa, o'quv bo'limiga murojaat qiling.*

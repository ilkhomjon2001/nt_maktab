# Markaziy server (VPS) va sinfxona kompyuterlari

Platforma uch xil rejimda ishlaydi. Rejim `config.json` faylida tanlanadi:

| Rejim | `config.json` | Vazifasi |
|---|---|---|
| **Markaziy server** (VPS, internetda) | `"central": true` | Testlar shu yerda tuziladi va tahrirlanadi. Barcha natijalar shu yerga yig'iladi, ustozlar shu yerda baholaydi (AI bilan ham). |
| **Lokal server** (sinfxona kompyuteri) | `"centralUrl"` va `"deviceKey"` | Testlarni markazdan oladi. O'quvchilar shu yerda, internetsiz test ishlaydi. Imtihon tugashi bilan natija markazga yuboriladi. |
| **Mustaqil** | ikkalasi ham yo'q | Oldingidek, bitta kompyuterda. |

## Qanday ishlaydi

- Lokal server **har 5 daqiqada** va **har bir imtihon tugaganda** markaz bilan sinxronlanadi. Ustoz panelidagi **🔄 Hozir sinxronlash** tugmasi bilan darhol ham sinxronlash mumkin.
- **Testlar** markazdan olinadi va lokalda **🔗 Markazdan** belgisi bilan chiqadi. Ular lokalda tahrirlanmaydi va o'chirilmaydi.
  - Markazda test tahrirlansa, keyingi sinxronlashda lokalda ham yangilanadi.
  - Markazda o'chirilsa, lokaldan ham olib tashlanadi.
- **Ustozlar va parollari** markazdan olinadi. Ustoz lokal kompyuterga o'z loginidan, internetsiz ham kiradi. Ustoz qo'shish va parolni tiklash faqat markazda.
- **Natijalar:**
  - Internet bo'lmasa, natija navbatda kutadi va internet paydo bo'lganda o'zi yuboriladi. Natijalar yo'qolmaydi.
  - Bir natija ikki marta yuborilsa ham, markazda bitta bo'lib qoladi.
- **Baholash** (ochiq javoblar, AI bilan baholash) faqat markazda. Lokalda hisobotni faqat ko'rish mumkin.
- Markazda hisobotlar ro'yxatida har bir natija qaysi sinfxonadan kelgani ko'rinadi.

## 1. VPS tayyorlash (bir marta)

Ubuntu 22.04 yoki 24.04 bo'lgan VPS ishlatiladi. Eng kichik tarif yetadi: 1 GB RAM.

```bash
# Node.js 22
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v          # v22.13 yoki yangi bo'lishi kerak
```

## 2. Ma'lumotlarni ko'chirish

1. **Shu kompyuterda** yangilangan platformani bir marta ishga tushiring (`start.bat`), keyin yoping. Bunda har bir testga noyob raqam (UID) beriladi.
2. Platforma papkasini VPS'ga ko'chiring, masalan `/opt/interaktiv-test`. `data/platform.db` ham birga ketsin: testlar va ustozlar markazga shu fayl bilan o'tadi. `data/backups` shart emas.
3. VPS'dagi `config.json`:
   ```json
   {
     "port": 3000,
     "central": true,
     "teacherPassword": "KUCHLI-YANGI-PAROL",
     "maxStudents": 60,
     "geminiApiKey": "AI baholash uchun kalit",
     "anthropicApiKey": "",
     "aiModel": "claude-opus-4-8"
   }
   ```
   > Server internetda turadi — administrator parolini albatta kuchli qiling. 10 marta noto'g'ri urinishdan keyin login 10 daqiqaga bloklanadi.

## 3. Doim ishlab turishi uchun (systemd)

`/etc/systemd/system/interaktiv-test.service`:
```ini
[Unit]
Description=Interaktiv test platformasi (markaziy server)
After=network.target

[Service]
WorkingDirectory=/opt/interaktiv-test
ExecStart=/usr/bin/node server.js
Restart=always
Environment=NO_OPEN=1

[Install]
WantedBy=multi-user.target
```
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now interaktiv-test
sudo systemctl status interaktiv-test     # "active (running)" bo'lishi kerak
```

## 4. HTTPS (domen bilan, majburiy)

Domenning (masalan `test.najot.uz`) A yozuvini VPS IP manziliga yo'naltiring, keyin Caddy'ni o'rnating. Caddy sertifikatni o'zi oladi va yangilab turadi.
```bash
sudo apt install -y caddy
echo 'test.najot.uz {
  reverse_proxy localhost:3000
}' | sudo tee /etc/caddy/Caddyfile
sudo systemctl reload caddy
sudo ufw allow 80,443/tcp && sudo ufw deny 3000/tcp
```
Shundan keyin markaz manzili: `https://test.najot.uz/teacher`.

## 5. Sinfxona kompyuterini ulash (config.json siz)
1. Markazga administrator bo'lib kiring va **💻 Qurilmalar** bo'limini oching. Nom yozing (masalan "IT xonasi") va **Qo'shish** ni bosing.
2. Ekranda **ulash havolasi** chiqadi, masalan `https://.../ulash/4829-1375`.
   - U **30 daqiqa** amal qiladi va faqat **bir marta** ishlatiladi.
   - **Havolani nusxalash** tugmasi bor.
3. Maktab kompyuterida platformani oching (`start.bat`) va ustoz paneliga **administrator** bo'lib kiring.
4. **🔗 Markaziy serverga ulash** ni bosing, havolani kiriting va **Ulash** ni bosing. Kompyuter darhol ulanadi va testlarni yuklab oladi, qayta ishga tushirish shart emas.
- **Kompyuter almashtirilsa yoki kod muddati tugasa:** markazda qurilma yonidagi **Ulash kodi** tugmasi yangi havola beradi. Eski ulanish bekor bo'ladi.
- **Uzish:** maktab kompyuteridagi kartada **Uzish** tugmasi bor. Navbatda yuborilmagan natija bo'lsa, avval sinxronlanadi.
- **Boshqa usul:** qurilma qo'shilganda "config.json orqali" bo'limida `centralUrl` va `deviceKey` qatorlari ham ko'rsatiladi. Ularni config.json ga yozib ham ulash mumkin.

## 6. Dasturni yangilash (zipsiz)
- Markaziy serverdagi dastur yangilansa, maktab kompyuterlarida bosh sahifadagi kartada **⬆ Dasturning yangi versiyasi bor** xabari chiqadi. Kompyuter 5 daqiqa ichida yoki "Hozir sinxronlash" bosilganda buni tekshiradi.
- Administrator **Yangilash** ni bosadi. O'zgargan fayllar yuklab olinadi va har biri SHA-256 bilan tekshiriladi. Eski nusxalar `data/backups/dastur-...` ga saqlanadi, platforma o'zi qayta ishga tushadi va sahifa o'zi yangilanadi.
- **Hech qachon tegilmaydi:** `config.json`, `data/` (testlar, natijalar), `music/`, `start.bat`.
- **Dars yoki imtihon ketayotganda** yangilanish o'rnatilmaydi, tugagach o'rnatiladi.
- **Qayta ishga tushish** uchun platforma `start.bat` orqali ochilgan bo'lishi kerak. Aks holda "start.bat ni qayta ishga tushiring" degan xabar chiqadi.
- Bitta fayl ham buzilgan holda kelsa, yangilanish butunlay bekor qilinadi va hech narsa o'zgarmaydi.

## 7. Zaxira nusxa

Markaz `data/backups` papkasiga zaxira oladi:
- har 2 soatda va har imtihondan keyin — `platform-...db` (oxirgi 30 tasi);
- har kuni bitta — `kunlik-YYYYMMDD.db` (oxirgi 30 kun).

**VPS'dan tashqarida zaxira.** Server butunlay ishdan chiqsa, uning ichidagi zaxira ham yo'qoladi. Shuning uchun baza boshqa kompyuterga ham yuklab olinadi:
- `GET /api/backup/db` — bazaning izchil nusxasi (ishlab turgan platforma to'xtatilmaydi), `GET /api/backup/uploads` — rasmlar ro'yxati (rasmlar `/uploads/<nom>` dan olinadi).
- Kirish: `X-Backup-Key` sarlavhasi (faqat zaxira uchun kalit; ustoz yoki administrator huquqini bermaydi) yoki administrator sessiyasi.
- Kalit: administrator `POST /api/backup/key` bilan yangisini yaratadi (eskisi bekor bo'ladi). Bazada faqat kalitning SHA-256 xeshi saqlanadi.
- Administrator kompyuterida `D:\interaktiv-zaxira\zaxira-olish.mjs` har kuni (Windows Task Scheduler, «Interaktiv test zaxirasi») bazani va rasmlarni yuklab oladi; batafsil — o'sha papkadagi `O'QING.txt`.

# Panduan Deploy Mandiri (Node.js + PostgreSQL + Google Sheets)

Aplikasi **Undian Pacu** berjalan sepenuhnya di atas **Node.js + PostgreSQL** dengan sinkronisasi otomatis opsional ke **Google Sheets (Apps Script)** — tanpa memerlukan Firebase untuk autentikasi maupun database.

---

## Tahap 1: Siapkan Backup Data (Jika Pindah Server)

1. Masuk ke halaman `/admin1`.
2. Buka menu **Database & Backup**.
3. Unduh **Download Dump SQL (.sql)** dan **Download Full JSON** (atau sinkronkan ke Google Sheet lewat Apps Script).

---

## Tahap 2: Siapkan PostgreSQL & Environment di Hostinger

### A. Database PostgreSQL
- Buat 1 database PostgreSQL baru (misalnya `undian_pacu`) beserta user & password-nya.
- Anda **tidak perlu** membuat tabel secara manual — saat server Node.js pertama kali dijalankan, `ensureDatabaseSchemaDb()` otomatis membuat seluruh tabel beserta indeksnya.

### B. Variabel Lingkungan (`.env`)
Buat file `.env` di folder aplikasi pada server Hostinger (atau isi di panel Environment Variables Node.js Hostinger):

```env
NODE_ENV=production
PORT=3000
APP_URL=https://domain-anda.com

# Koneksi PostgreSQL (gunakan salah satu: DATABASE_URL atau parameter SQL_* terpisah)
DATABASE_URL=postgresql://USER_DB:PASSWORD_DB@localhost:5432/NAMA_DB
SQL_SSL=false

# Email Admin utama untuk panel /admin1
ADMIN_EMAIL=alkissaputra@gmail.com
ADMIN_PASSWORD=
```

*(Opsional)* Tambahkan `GEMINI_API_KEY=...` untuk fitur AI parser & generator ringkasan berita, serta `SESSION_SECRET=` berisi string acak panjang agar sesi login bertahan saat server restart.

---

## Tahap 3: Build & Jalankan di Hostinger

1. Install dependensi dan build aplikasi:
   ```bash
   npm install
   npm run build:hostinger
   ```
   Perintah ini membangun:
   - Frontend statis di `dist/`
   - Bundle server produksi siap jalan di `dist-server/server.js`
2. Jalankan server:
   ```bash
   npm run start:hostinger
   ```
   Atau dengan PM2:
   ```bash
   pm2 start npm --name "undian-pacu" -- run start:hostinger
   pm2 save
   ```
3. Arahkan reverse proxy Nginx/Apache/OpenLiteSpeed ke `http://127.0.0.1:3000`.

---

## Tahap 4: Klaim Admin & Pulihkan Data

1. Buka `https://domain-anda.com/admin1` lalu buat kata sandi admin pertama kali.
2. Pulihkan data dari file backup dengan salah satu cara:
   - **Via UI Admin**: buka **Database & Backup** -> **Pulihkan (Restore) dari File Backup JSON** -> unggah file `.json` -> klik **Pulihkan Data Sekarang**.
   - **Via Google Sheets Apps Script**: tempel URL Web App Apps Script Anda di panel **Database Google Sheet & Apps Script** lalu klik **Tarik Data dari Sheet**.
   - **Via CLI PostgreSQL**: `psql "$DATABASE_URL" -f migrasi-hostinger-postgresql-XXXX.sql`.

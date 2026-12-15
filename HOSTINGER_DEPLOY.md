# Panduan Migrasi dari Firebase & Deploy ke Hostinger (Node.js + PostgreSQL)

Aplikasi **Undian Pacu** kini mendukung mode **Hostinger Standalone** sepenuhnya tanpa bergantung pada Firebase (baik autentikasi maupun database Firestore). Semua fitur inti — undian bagan hilir, profil jalur, klasemen, tebak pemenang, artikel media, pengumuman, saran, dan login `Nama + Kata Sandi` — berjalan langsung di **Node.js + PostgreSQL**.

---

## Tahap 1: Ambil / Ekspor Data Sebelum Meninggalkan Firebase

Sebelum memindahkan layanan ke Hostinger, ambil salinan lengkap data Anda dari panel admin saat ini:

1. Masuk ke halaman `/admin1`.
2. Buka menu **Database & Backup** (`Migrasi Hostinger & Backup`).
3. Pada kartu **Pusat Migrasi ke Hostinger**:
   - **Jika data masih berada di Firebase Firestore**: masuk dengan Google Administrator, klik **Tarik Data dari Firestore**, lalu simpan hasil tarikannya ke **Simpan JSON dari Firestore** dan **Simpan SQL dari Firestore**.
   - **Jika data sudah ada di database server saat ini**: klik langsung **Download Full JSON** dan **Download Dump SQL (.sql)**.
4. Simpan kedua file (`.json` dan `.sql`) di komputer Anda.

> **Catatan tentang Kata Sandi Pengguna**: Akun pengguna lama yang sebelumnya hanya login memakai Google di Firebase tidak memiliki kata sandi lokal. Setelah bermigrasi ke Hostinger, Admin dapat mengaturkan kata sandi sementara bagi pengguna melalui menu **Pengguna & ACC**, atau pengguna mendaftar akun baru via Nama & Kata Sandi.

---

## Tahap 2: Siapkan PostgreSQL & Environment di Hostinger

### A. Database PostgreSQL
- **VPS Hostinger** atau **Hostinger PostgreSQL / Supabase / Neon**: buat 1 database PostgreSQL baru (misalnya `undian_pacu`) beserta user & password-nya.
- Anda **tidak perlu** membuat tabel secara manual — saat server Node.js pertama kali dijalankan, `ensureDatabaseSchemaDb()` otomatis membuat ke-13 tabel beserta indeksnya.

### B. Variabel Lingkungan (`.env`)
Buat file `.env` di folder aplikasi pada server Hostinger (atau isi di panel Environment Variables Node.js Hostinger):

```env
NODE_ENV=production
PORT=3000
APP_URL=https://domain-anda.com

# Koneksi PostgreSQL (gunakan salah satu: DATABASE_URL atau parameter SQL_* terpisah)
DATABASE_URL=postgresql://USER_DB:PASSWORD_DB@localhost:5432/NAMA_DB
SQL_SSL=false

# Wajib true di Hostinger agar Firebase tidak diperlukan
DISABLE_FIREBASE_AUTH=true
VITE_DISABLE_FIREBASE=true

# Email Admin utama untuk panel /admin1
ADMIN_EMAIL=alkissaputra@gmail.com
ADMIN_PASSWORD=
```

*(Opsional)* Jika ingin memakai AI import / generator berita, tambahkan juga `GEMINI_API_KEY=...`.
*(Direkomendasikan di produksi)* Tambahkan `SESSION_SECRET=` berisi string acak panjang (misalnya hasil `openssl rand -hex 32`) agar sesi login tidak ter-reset saat server restart.

---

## Tahap 3: Build & Jalankan di Hostinger

### Opsi A — Hostinger VPS (Ubuntu / Debian dengan PM2 & Nginx)

1. Upload seluruh kode proyek (tanpa `node_modules`) ke server, misalnya ke `/var/www/undian-pacu`.
   *(File `firebase-applet-config.json` boleh dihapus atau diabaikan karena `VITE_DISABLE_FIREBASE=true` & `DISABLE_FIREBASE_AUTH=true` menonaktifkannya.)*
2. Install dependensi dan build aplikasi:
   ```bash
   npm install
   npm run build:hostinger
   ```
   Perintah ini membangun:
   - Frontend statis bebas Firebase di `dist/`
   - Bundle server produksi siap jalan di `dist-server/server.js`
3. Jalankan server dengan PM2:
   ```bash
   pm2 start npm --name "undian-pacu" -- run start:hostinger
   pm2 save
   ```
4. Arahkan reverse proxy Nginx/Apache/OpenLiteSpeed ke `http://127.0.0.1:3000`.

### Opsi B — Hostinger Shared / Web App Hosting Node.js (hPanel)

1. Jalankan di komputer lokal (atau via SSH di server):
   ```bash
   npm install
   npm run build:hostinger
   ```
2. Upload proyek (termasuk folder `dist/` dan `dist-server/` serta `package.json`) ke root aplikasi Node.js di hPanel.
3. Pada pengaturan Node.js hPanel:
   - **Startup File / Entry Point**: `dist-server/server.js` (atau start command `npm run start:hostinger`)
   - **Environment Variables**: isi variabel `.env` seperti pada Tahap 2.
4. Klik **Restart / Start** aplikasi.

---

## Tahap 4: Klaim Admin & Impor Data Migrasi

1. Buka `https://domain-anda.com/admin1`.
2. Karena baru pertama kali dijalankan di database kosong, halaman `/admin1` akan menampilkan formulir **Aktifkan Kata Sandi Admin Pertama Kali** untuk email admin utama Anda (`ADMIN_EMAIL`).
3. Buat kata sandi admin lalu masuk.
4. Pulihkan data lama Anda dengan salah satu dari dua cara berikut:
   - **Cara Termudah (UI Admin)**: Masuk ke tab **Database & Backup** -> **Pulihkan (Restore) dari File Backup JSON** -> unggah file `backup-undian-pacu-lengkap-*.json` yang diunduh pada Tahap 1 -> klik **Pulihkan Data Sekarang**.
   - **Cara CLI PostgreSQL (File `.sql`)**:
     ```bash
     psql "$DATABASE_URL" -f migrasi-hostinger-postgresql-XXXX.sql
     ```
     *(Jalankan setelah server berjalan minimal sekali atau setelah `npx drizzle-kit push`, karena server otomatis membuat seluruh tabel saat start).*

Setelah selesai, seluruh data Jalur, Iven, Bagan Undian, Berita, Pengumuman, Saran, Galeri, Pengaturan Tema, dan Pengguna sudah aktif 100% di Hostinger tanpa Firebase.

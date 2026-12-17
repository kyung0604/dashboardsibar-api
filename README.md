# Dashboard RSUD Sidoarjo Barat

Aplikasi terpadu **Dashboard RSUD Sidoarjo Barat** berbasis **Laravel 13** (API backend + tampilan frontend dashboard dalam satu repository).

## Struktur Utama

- `resources/views/dashboard.blade.php` — Entry view frontend (`GET /`).
- `public/assets/` — Aset frontend (HTML/CSS/JS, library PDF `pdf-lib.min.js`, dan logo).
- `routes/web.php` — Route halaman utama (`/`) serta endpoint API dasar.
- `routes/dashboard-layanan.php` — Endpoint `/api/igd`, `/api/mne`, `/api/peristi`, `/api/intensive`.
- `routes/dashboard-penjaminan.php` — Endpoint `/api/penjaminan`.
- `routes/dashboard-laporan.php` — Endpoint `/api/laporan`.
- `routes/dashboard-operasional.php` — Endpoint `/api/pelayanan-bed` dan `/api/pendapatan`.
- `config/dashboard_*.php` — Pemetaan kode ruangan/unit dan konfigurasi view operasional SIMRS.

## Persyaratan Server

- PHP `^8.3` dengan ekstensi standar Laravel & `pdo_mysql` (sesuai koneksi DB SIMRS).
- Composer.
- Web server Apache (`mod_rewrite` aktif untuk `public/.htaccess`) atau Nginx dengan DocumentRoot diarahkan ke folder `public/`.

## Instalasi Lokal & Server

1. Clone repository lalu masuk ke direktori project:
   ```bash
   composer install --no-dev --optimize-autoloader
   ```
   *(Untuk development lokal, jalankan `composer install` tanpa `--no-dev`.)*
2. Salin konfigurasi environment:
   ```bash
   cp .env.example .env
   php artisan key:generate
   ```
3. Sesuaikan koneksi database SIMRS dan kode unit di `.env`:
   - `APP_ENV=production` dan `APP_DEBUG=false` (di server produksi)
   - `APP_URL=https://domain-anda`
   - `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`
   - `DASHBOARD_IGD_CODES`, `DASHBOARD_MNE_CODES`, `DASHBOARD_INCLUDE_ICCU`, serta view operasional jika digunakan.
4. Pastikan folder `storage/` dan `bootstrap/cache/` dapat ditulis oleh user web server.
5. (Opsional di produksi) Cache konfigurasi dan route:
   ```bash
   php artisan config:cache
   php artisan route:cache
   php artisan view:cache
   ```

## Menjalankan Secara Lokal

```bash
php artisan serve
```

Lalu buka `http://127.0.0.1:8000` di browser (atau akses melalui virtual host / subfolder XAMPP ke `public/`). Frontend akan otomatis memanggil API `/api/*` pada origin yang sama tanpa perlu port terpisah.

## Pengujian

```bash
php artisan test
```

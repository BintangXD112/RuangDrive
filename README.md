# Ruang Drive

Dasbor pribadi untuk mencari dan mengelola file dari beberapa akun Google Drive. Pengguna masuk dengan kode verifikasi email sebelum dasbor atau API Drive dapat diakses.

## Produksi

Alamat produksi adalah [cloud.bintangxd.my.id](https://cloud.bintangxd.my.id). Vercel menjalankan fungsi Node.js. PostgreSQL menyimpan akun Ruang Drive, sesi, pembatasan permintaan kode, dan metadata koneksi. Resend mengirim kode verifikasi. File diproses lewat Google Drive API dan token penyegaran disimpan terenkripsi.

Masukkan variabel berikut melalui pengaturan proyek Vercel. Gunakan tipe **Sensitive** untuk kunci, token, dan URL yang memuat kredensial.

| Variabel | Nilai |
| --- | --- |
| `APP_ORIGIN` | `https://cloud.bintangxd.my.id` |
| `DATABASE_URL` | URL PostgreSQL untuk role aplikasi dengan hak baca dan tulis dalam skema `ruang_drive` |
| `DATABASE_CA_PEM` | Isi sertifikat CA proyek Aiven dari menu **Overview** |
| `AUTH_KEY`, `APP_KEY` | Dua kunci berbeda, masing-masing 32 byte dalam Base64 |
| `RESEND_API_KEY` | Kunci Resend dengan izin mengirim dari domain pengirim terverifikasi |
| `RESEND_FROM` | Alamat pengirim, misalnya `Ruang Drive <no-reply@bintangxd.my.id>` |
| `ALLOWED_EMAILS` | Alamat pengguna yang boleh masuk, dipisahkan koma |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Kredensial OAuth Google untuk menghubungkan akun Drive |

Aiven menggunakan CA proyek untuk memverifikasi identitas dan nama host database. Ambil sertifikat dari konsol resmi Aiven. [Panduan Node.js Aiven](https://aiven.io/docs/products/postgresql/howto/connect-node)

## Instalasi lokal dan migrasi

Gunakan Node.js 22.9 atau yang lebih baru.

```powershell
npm.cmd ci
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Jalankan perintah pembuat kunci dua kali, lalu isi `.env`. Gunakan `APP_ORIGIN=http://localhost:3000` untuk akses lokal. Simpan kredensial operator di `MIGRATION_DATABASE_URL` saat menjalankan migrasi lokal. Migrasi membaca sertifikat dari `DATABASE_CA_PEM` atau dari jalur `PGSSLROOTCERT`.

```powershell
npm.cmd run db:migrate
npm.cmd run check
npm.cmd start
```

## Hubungkan Google Drive

1. Buat proyek di [Google Cloud Console](https://console.cloud.google.com/) dan aktifkan [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com).
2. Di Google Auth Platform, isi **Branding** dan pilih **External** pada **Audience** untuk beberapa akun Google pribadi. Saat berstatus **Testing**, tambahkan semua akun Drive yang akan dihubungkan ke **Test users**. [Panduan Google Auth Platform](https://support.google.com/cloud/answer/15544987)
3. Tambahkan scope `https://www.googleapis.com/auth/drive` di **Data Access** untuk mengelola file yang sudah ada. [Daftar scope Drive API](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
4. Buat OAuth client tipe **Web application**. Daftarkan `https://cloud.bintangxd.my.id/oauth/callback` sebagai **Authorized redirect URI**. Tambahkan `http://localhost:3000/oauth/callback` jika OAuth juga digunakan dalam pengembangan lokal. [Panduan OAuth aplikasi web](https://developers.google.com/identity/protocols/oauth2/web-server)
5. Isi kredensial Google di Production Environment Variables lalu deploy ulang. Masuk ke Ruang Drive dengan kode email, klik **Tambah akun**, lalu beri izin untuk setiap akun Google.

Kode email berlaku 10 menit dan hanya bisa dipakai sekali. Koneksi Google ditautkan ke akun Ruang Drive yang sedang masuk. Gunakan **Hubungkan ulang** jika otorisasi Drive kedaluwarsa. Google memberi masa berlaku tujuh hari pada otorisasi aplikasi External berstatus Testing yang meminta scope Drive. [Aturan Audience Google](https://support.google.com/cloud/answer/15549945)

## Ilustrasi dasbor

[public/drive-hero.png](public/drive-hero.png) dibuat dengan alat imagegen bawaan menggunakan prompt berikut.

> Use case: stylized-concept. Asset: horizontal dashboard hero graphic. Single lavender translucent 3D glass cloud paired with two floating violet file-folder tiles, orbiting on fine elliptical lines, with sparse tiny violet stars. Sophisticated dark productivity app visual, near-black purple background #181426, softly luminous purple light. Put the complete motif on the right half, leave the left half almost flat near-black purple as negative space, no text, no logos, no watermark. Wide landscape framing.

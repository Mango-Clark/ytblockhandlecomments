<!-- Generated from src/template templates by npm run build. Edit the templates instead. -->
# Panduan Kontribusi

[English](../../CONTRIBUTING.md) | [한국어](../ko-kr/CONTRIBUTING.md) | [Bahasa Indonesia](CONTRIBUTING.md)

## Sebelum Memulai

- Baca `AGENTS.md` di root repositori dan semua `AGENTS.md` yang berlaku untuk area yang akan diubah.
- Mulai dari `dev`. Jangan bekerja langsung di `master`.
- Gunakan branch yang sesuai tujuan, dengan format `feature/<slug>`, `fix/<slug>`, atau `docs/<slug>`.

## Membuat Perubahan

- Jaga setiap perubahan tetap terfokus dan pertahankan perubahan lain yang sudah ada di pohon kerja.
- Edit sumber TypeScript di `src/`; `ytblockhandlecomments.js` adalah berkas hasil generasi. Setelah mengubah sumber, jalankan `npm run build` dan sertakan hasil generasinya.
- Edit dokumentasi hasil generasi melalui `src/template/` dan jalankan `npm run build`. Kelola `docs/AGENTS.md` secara langsung.
- Jika hanya memperbarui TODO, edit `src/template/docs/TODO.md` dan `docs/TODO.md` secara langsung. Lewati build dan sertakan perubahan dalam commit berikutnya.
- Perbarui bahasa Inggris terlebih dahulu, lalu terjemahan dokumen yang tercantum di `i18n-mason.toml`. Pertahankan urutan bagian, tautan, perintah, tanggal, dan versi.
- UI dan README mendukung sepuluh bahasa. Perbarui kontrak pesan bahasa Inggris terlebih dahulu, lalu semua katalog dan terjemahan README. Pertahankan parameter, perintah, dan identifier mesin. Nama bahasa asli, path README, dan kredit penerjemah dikelola di `src/i18n/locales.ts`; cakupan dicatat di `i18n-mason.toml`.
- Letakkan dokumentasi non-Inggris di `docs/<locale>/` dan template dokumentasi hasil generasi di lokasi yang sesuai di `src/template/docs/<locale>/`. CONTRIBUTING bahasa Korea dikelola langsung di `docs/ko-kr/CONTRIBUTING.md`.
- Catat perubahan teknis yang berarti di bagian `Unreleased` pada CHANGELOG terkait dengan kategori Keep a Changelog yang sudah ada.
- Deskripsi perilaku pengguna, penyimpanan, dan kompatibilitas harus sesuai dengan implementasi.

## Validasi dan Pengajuan

- Jalankan `npm run verify` sebelum mengajukan perubahan. Perintah ini memeriksa lint kode dan Markdown, tipe, tes, build, serta hasil generasi.
- Untuk pemeriksaan lebih kecil selama pengerjaan, gunakan `npm run lint`, `npm run lint:markdown`, `npm run typecheck`, `npm test`, `npm run build`, atau `npm run check:build`.
- Gunakan Conventional Commit dengan tipe yang diizinkan, misalnya `docs: add contribution guide` atau `fix: preserve pair state`.
- Buat pull request dengan target `dev`. Rangkum perubahan dan cantumkan perintah validasi beserta hasilnya. Jangan push langsung ke `master`.
- Jangan mengubah versi atau membuat release tanpa permintaan eksplisit. Release menggunakan `npm run bump:version -- <MAJOR.MINOR.PATCH>`.
- Untuk merilis commit dari riwayat dev, gunakan `npm run bump:version -- <MAJOR.MINOR.PATCH> --base <SHA>`.

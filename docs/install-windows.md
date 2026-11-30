# WKND Deck di Windows

Panduan memasang dan memakai app WKND Deck di Windows 10 atau 11 (64-bit). Versi Windows masih **uji coba**. Kalau ada yang tidak jalan, laporkan beserta screenshot-nya (lihat [Kalau ada masalah](#kalau-ada-masalah)).

## 1. Pasang app

1. Buka halaman rilis terbaru: <https://github.com/xfrz-ai/deck-builder/releases/latest>.
2. Download **`WKND-Deck-Setup-<versi>-x64.exe`**.
3. Jalankan file itu. Windows akan menampilkan **"Windows protected your PC"**, karena installer ini belum ditandatangani. Klik **More info**, lalu **Run anyway**.
4. App terpasang dan langsung terbuka. Tidak perlu hak admin. Shortcut **WKND Deck** ada di Start Menu dan Desktop.

Update berikutnya datang sendiri: app memeriksanya setiap kali dibuka, lalu meminta restart. Tidak perlu download ulang.

## 2. Pasang agen AI (sekali saja)

Fitur **Create with AI** memakai agen AI milikmu sendiri. Pilih salah satu. Claude Code yang disarankan untuk Windows.

### Claude Code (disarankan)

1. Pasang **Git for Windows** dari <https://git-scm.com/download/win>, dengan pilihan bawaan. Claude Code memakainya untuk menjalankan perintah.
2. Buka **PowerShell** dan jalankan:

   ```powershell
   irm https://claude.ai/install.ps1 | iex
   ```

3. Tutup PowerShell, buka lagi, lalu ketik `claude` dan login dengan akun Claude-mu. Setelah berhasil, PowerShell boleh ditutup.

### Codex (alternatif)

1. Pasang **Node.js** versi LTS dari <https://nodejs.org>.
2. Di PowerShell: `npm install -g @openai/codex`, lalu `codex login`.

## 3. Mulai bikin deck

1. Buka **WKND Deck**. Kalau tadi app sudah terbuka sebelum agen dipasang, tutup app dulu lalu buka lagi.
2. Di Library, buka panel **Create with AI**. Pastikan agenmu (Claude Code atau Codex) aktif di kartu **AI agent**.
3. Tulis brief-nya, misalnya:

   > Buatkan deck pitching 10 slide untuk [klien]: [masalah mereka], [solusi kita], [timeline], [investasi]. Bahasa Indonesia.

4. Agen mengirim storyline dulu. Setujui, lalu deck dibangun slide demi slide di Library.
5. Buka deck-nya untuk diedit manual, lalu **Export** ke PowerPoint (`.pptx`).

Untuk gaya **WKND Journal**, sebut saja di brief: "Buatkan deck WKND Journal untuk …".

## Kalau ada masalah

| Gejala | Coba ini |
|---|---|
| SmartScreen tidak menampilkan "Run anyway" | Klik **More info** dulu; tombolnya baru muncul setelah itu |
| Agen tertulis "not installed" | Tutup app lalu buka lagi. Kalau masih, sign out dari Windows lalu login lagi, supaya perintah `claude` atau `codex` dikenali |
| Agen tertulis "not logged in" | Buka PowerShell, jalankan `claude` (atau `codex login`), login, lalu buka app lagi |
| Agen berhenti di tengah atau error | Kirim lagi pesan terakhir. Kalau tetap gagal, laporkan |

Saat melapor, sertakan:

- screenshot layar yang bermasalah;
- prompt yang dipakai;
- versi Windows dan agen yang dipakai (Claude Code atau Codex).

Data deck tersimpan di komputermu sendiri (`%APPDATA%\WKND Deck`), tidak di cloud.

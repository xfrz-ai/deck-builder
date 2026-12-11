# WKND Deck di Mac

Panduan memasang dan memakai app WKND Deck di Mac dengan macOS 12 atau lebih baru, baik **Apple Silicon** (M1–M4) maupun **Intel**. Kalau ada yang tidak jalan, laporkan beserta screenshot-nya (lihat [Kalau ada masalah](#kalau-ada-masalah)).

## 1. Pasang app

1. Buka halaman rilis terbaru: <https://github.com/xfrz-ai/deck-builder/releases/latest>, lalu di bagian **Assets** download file app untuk Mac kamu:
   - **Apple Silicon (M1–M4):** `WKND.Deck-<versi>-arm64.dmg`
   - **Intel:** `WKND.Deck-<versi>-x64.dmg`

   Cek jenisnya di menu Apple → **About This Mac**: baris **Chip** (Apple M…) berarti Apple Silicon, baris **Processor** (Intel …) berarti Intel. Cukup download sekali; versi terbaru datang sendiri sebagai update (langkah 4).
2. Buka file `.dmg`, lalu seret **WKND Deck** ke folder **Applications**.
3. Buka WKND Deck dari Applications. Karena app belum di-sign Apple, macOS memblokirnya saat pertama kali dibuka:
   - buka **System Settings → Privacy & Security**;
   - scroll ke bawah, klik **Open Anyway** di baris WKND Deck, lalu konfirmasi.

   Langkah ini cukup sekali. Kalau tombol **Open Anyway** tidak muncul, jalankan di Terminal:

   ```sh
   xattr -dr com.apple.quarantine "/Applications/WKND Deck.app"
   ```

4. Biarkan app terbuka sebentar. App mengunduh versi terbaru di belakang layar lalu meminta **restart**. Setelah itu app sudah versi terbaru, dan update berikutnya juga datang dengan cara yang sama.

## 2. Pasang agen AI (sekali saja)

Fitur **Create with AI** memakai agen AI milikmu sendiri. Pilih salah satu; Claude Code yang disarankan.

### Claude Code (disarankan)

1. Buka **Terminal** dan jalankan:

   ```sh
   curl -fsSL https://claude.ai/install.sh | bash
   ```

2. Ketik `claude` dan login dengan akun Claude-mu. Setelah berhasil, Terminal boleh ditutup.

### Codex (alternatif)

1. Pasang Codex CLI, misalnya `npm install -g @openai/codex` (butuh Node.js) atau `brew install codex`.
2. Jalankan `codex login`.

## 3. Mulai bikin deck

1. Buka **WKND Deck**. Kalau tadi app sudah terbuka sebelum agen dipasang, tutup dengan **Cmd+Q** lalu buka lagi.
2. Di Library, buka panel **Create with AI**. Pastikan agenmu aktif di kartu **AI agent**. **Claude Code · CLI (beta)** adalah pilihan bawaan.
3. Tulis brief-nya, misalnya:

   > Buatkan deck pitching 10 slide untuk [klien]: [masalah mereka], [solusi kita], [timeline], [investasi]. Bahasa Indonesia.

4. Agen mengirim storyline dulu. Setujui, lalu deck dibangun slide demi slide di Library.
5. Buka deck-nya untuk diedit manual, lalu **Export** ke PowerPoint (`.pptx`).

Untuk gaya **WKND Journal**, sebut saja di brief: "Buatkan deck WKND Journal untuk …".

## Kalau ada masalah

| Gejala | Coba ini |
|---|---|
| "WKND Deck can't be opened" | Ikuti langkah **Open Anyway** di atas, atau jalankan perintah `xattr` di Terminal |
| Agen tertulis "not installed" | Tutup app dengan Cmd+Q, lalu buka lagi. Pastikan `claude --version` (atau `codex --version`) jalan di Terminal |
| Agen tertulis "not logged in" | Jalankan `claude` (atau `codex login`) di Terminal, login, lalu buka app lagi |
| Update tidak datang | Pastikan internet tersambung, buka app dan tunggu sekitar satu menit |
| Agen berhenti di tengah atau error | Kirim lagi pesan terakhir. Kalau tetap gagal, laporkan |

Saat melapor, sertakan:

- screenshot layar yang bermasalah;
- prompt yang dipakai;
- versi macOS dan agen yang dipakai (Claude Code atau Codex).

Data deck tersimpan di Mac-mu sendiri (`~/Library/Application Support/WKND Deck`), tidak di cloud.

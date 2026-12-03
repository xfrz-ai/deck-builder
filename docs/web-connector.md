# AI di versi web (WKND Deck connector)

Versi web di <https://deck-builder.xfrz-ai.workers.dev> punya **Create with AI** dan **Ask AI** seperti app desktop. AI-nya tetap Claude Code atau Codex milik user, dijalankan di komputer user sendiri oleh program kecil di background bernama **connector**. Tidak ada server kita di tengah dan tidak ada biaya per deck.

Connector terpisah dari app desktop. Keduanya bisa terpasang bersamaan karena memakai port dan folder data yang berbeda. Deck buatan AI di web tidak muncul di app desktop, begitu pula sebaliknya.

## Yang dilihat user

1. Di Google Chrome (Mac atau Windows), user klik **Create with AI** atau **Ask AI**.
2. Muncul popup **Set up AI on this computer** berisi satu perintah dengan kode pairing.
3. User paste perintah itu di Terminal (Mac) atau PowerShell (Windows). Perintah ini memasang connector, menyalakannya, dan mendaftarkan kode.
4. Chrome bisa bertanya apakah situs boleh mengakses aplikasi lain di perangkat ini. User klik **Allow**.
5. Popup menutup sendiri dan panel AI terbuka. Sejak itu Create with AI langsung terbuka tanpa popup.

Syaratnya Claude Code atau Codex sudah terpasang dan login. Di Safari, popup-nya **Use Google Chrome for AI**: Safari tidak mengizinkan halaman https memanggil `http://127.0.0.1`. Fitur lain di Safari tetap jalan.

## Mengelola connector

Connector menyala sendiri setiap login. Semua perintah berjalan di user itu saja, tanpa admin.

| Untuk | Mac (Terminal) | Windows (PowerShell) |
|---|---|---|
| Cek status | `~/.wknd-deck/connector/runtime/bin/node ~/.wknd-deck/connector/launcher.cjs status` | `& "$HOME\.wknd-deck\connector\runtime\node.exe" "$HOME\.wknd-deck\connector\launcher.cjs" status` |
| Hentikan sampai login berikutnya | `… launcher.cjs stop` | `… launcher.cjs stop` |
| Lupakan semua browser yang sudah di-pair | `… launcher.cjs reset` | `… launcher.cjs reset` |
| Hapus connector | `curl -fsSL https://deck-builder.xfrz-ai.workers.dev/connector/install.sh \| bash -s -- uninstall` | `$env:WKND_CODE='uninstall'; irm https://deck-builder.xfrz-ai.workers.dev/connector/install.ps1 \| iex` |

`uninstall` menghapus login item, runtime dan bundle, tapi **menyimpan deck** di `data/`. Hapus folder `~/.wknd-deck/connector` untuk membuang semuanya. Log ada di `logs/connector.log`.

## Cara kerja

```
 Chrome: deck-builder.xfrz-ai.workers.dev
   │  fetch + Authorization: Bearer <token>      (setelah pairing saja)
   ▼
 127.0.0.1:8795  AI bridge       scripts/ai-bridge.mjs, mode connector
 127.0.0.1:8796  deck service    deck buatan AI, di data/
 127.0.0.1:8797  render site     salinan web untuk render slide ke PNG
   ▲
   │  dijalankan dan di-restart oleh
 launcher.cjs serve  ◀── LaunchAgent (Mac) / Run key + .vbs (Windows)
```

Port app desktop (4790, 8790, 8787) tidak dipakai, jadi tidak bentrok.

### Folder `~/.wknd-deck/connector`

| Isi | Untuk |
|---|---|
| `runtime/` | Node.js v24 yang diunduh `install.sh` atau `install.ps1`, dicek dengan SHA-256 yang di-pin di script |
| `launcher.cjs` | Launcher ([connector/launcher.ts](../connector/launcher.ts)): install, serve, status, stop, reset, uninstall |
| `bundles/` | Bundle connector bertanda tangan Ed25519, format dan kunci yang sama dengan bundle desktop ([electron/bundles.ts](../electron/bundles.ts)) |
| `data/` | Deck, `connection.json`, dan `web-tokens.json` (hash token pairing) |
| `cache/assets/` | Gambar yang diambil render site dari web saat dibutuhkan |
| `logs/`, `connector.pid`, `config.json` | Log (rotasi 5 MB), satu instance, dan origin untuk tes lokal |

Bundle berisi [connector/service.ts](../connector/service.ts) (menyalakan ketiga server), AI bridge, MCP server, CLI `wknd-deck`, skill, dan salinan web **tanpa** `assets/`. Batas Cloudflare 25 MiB per file, dan bundle tanpa gambar sekitar 1,7 MiB. Gambar diambil dari web lalu disimpan di `cache/`.

### Pairing dan keamanan

- **Kode** dibuat di browser (8 karakter, disimpan per tab). Perintah terminal mengirimnya ke `POST /connector/codes`. Rute ini menolak request yang punya `Origin`, jadi hanya program di komputer ini yang bisa menambah kode. Kode berlaku 15 menit dan sekali pakai.
- **Token**: browser menukar kode dengan token di `POST /connector/pair`. Bridge menyimpan hash SHA-256 token bersama origin yang mem-pair, dengan izin file 0600. Token dari origin lain ditolak.
- **Sebelum pairing**, hanya `GET /connector` (info versi) dan `/connector/pair` yang menjawab. Semua rute lain butuh `Origin` yang diizinkan dan token yang valid. Kalau tidak, jawabannya `401 NOT_PAIRED`.
- **Header Host** harus `127.0.0.1:<port>` atau `localhost:<port>`, untuk menolak DNS rebinding. CORS hanya untuk origin web.
- **Halaman web tidak menghubungi 127.0.0.1 sebelum user klik Create with AI atau Ask AI.** Tanpa token, client ([lib/ai/connector.ts](../lib/ai/connector.ts)) tidak mengirim request ke bridge, supaya Chrome tidak menampilkan prompt izin ke setiap pengunjung.
- Mode desktop dan `npm run dev` tidak berubah. Pairing hanya aktif kalau `AI_BRIDGE_WEB_ORIGINS` di-set.

### Update

`npm run deploy` membangun bundle baru dengan nomor build (detik Unix) dan menerbitkan `/connector/latest.json`. Saat user membuka AI dan build connector lebih lama, editor memanggil `POST /connector/restart`. Kalau AI sedang bekerja, jawabannya `409 BUSY` dan update ditunda. Bridge keluar dengan kode 75, launcher mengunduh bundle baru, memeriksa SHA-256 dan tanda tangan, lalu menyalakan ulang. Popup menampilkan **Updating WKND Deck** selama beberapa detik. Token tetap berlaku.

Yang tidak bisa di-update lewat restart adalah launcher dan runtime Node. Kalau `LAUNCHER_VERSION` atau `CONNECTOR_API` di [connector/constants.ts](../connector/constants.ts) dinaikkan, editor menampilkan **Update WKND Deck on this computer** dan meminta user menjalankan perintah lagi.

| Konstanta | Naikkan kalau |
|---|---|
| `CONNECTOR_API` | Rute bridge berubah sehingga editor baru tidak jalan dengan connector lama. Samakan dengan `api` di [scripts/ai-bridge.mjs](../scripts/ai-bridge.mjs). |
| `CONNECTOR_BUNDLE_API` | Bundle baru butuh launcher baru. Launcher lama menolak bundle ini. |
| `LAUNCHER_VERSION` | `launcher.ts` berubah. |

Untuk mengganti versi Node, ubah `NODE_VERSION` dan keempat SHA-256 di `install.sh` dan `install.ps1`, yang diambil dari `SHASUMS256.txt` di nodejs.org.

## Untuk developer

### Mencoba di lokal

Build produksi tanpa `NEXT_PUBLIC_AI_BRIDGE_URL` otomatis memakai mode connector. Untuk `next dev`, set `NEXT_PUBLIC_AI_CONNECTOR=1`.

```bash
npm run build && npm run connector:build   # butuh kunci di ~/.wknd-deck/bundle-signing-key.pem
```

Lalu sajikan `out/` dengan server statis apa pun di `http://localhost:3999`.

Di editor lokal, perintah di popup otomatis membawa `WKND_CONNECTOR_DEV=1 WKND_CONNECTOR_ORIGIN=http://localhost:3999`. Tambahkan `WKND_CONNECTOR_HOME=<folder tes>` dan `WKND_CONNECTOR_AUTOSTART=0` di depannya supaya tidak memakai folder asli dan tidak memasang login item. Origin selain web resmi hanya diterima kalau `localhost` atau `127.0.0.1`.

### Tes

`npm run test:connector` menguji pairing, gerbang bridge di mode connector, mode desktop yang tidak berubah, origin dan render site di deck service, cache gambar, dan format perintah install.

### Deploy

`npm run deploy` kini menjalankan `next build`, lalu `connector:build`, lalu `wrangler deploy`. `connector:build` butuh kunci penandatangan bundle di `~/.wknd-deck/bundle-signing-key.pem` (lihat [desktop-app.md](desktop-app.md)). Tanpa kunci itu deploy berhenti. Cek akun dengan `npx wrangler whoami` sebelum deploy.

## Batasan

- Hanya Chrome yang diuji. Safari diarahkan ke Chrome.
- Mac (Apple Silicon dan Intel) dan Windows (x64 dan ARM64). Linux belum.
- Deck buatan AI tersimpan di komputer, bukan di browser. Membukanya harus dari komputer dan browser yang sudah di-pair.

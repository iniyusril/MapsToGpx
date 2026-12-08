# MapsToGPX

Aplikasi web publik tanpa login untuk mengubah link directions Google Maps menjadi file GPX. Aplikasi membaca mode sepeda, motor, mobil, atau jalan kaki lalu menghitung ulang rutenya dengan profil OpenStreetMap yang sesuai, bukan API Google berbayar.

## Fitur

- Input link Google Maps `/maps/dir` atau `maps.app.goo.gl`
- Geocoding nama lokasi dengan Photon (atau Nominatim/self-hosted)
- Routing dengan OSRM bike/car/foot dan Valhalla motorcycle sesuai mode link
- Pratinjau Leaflet/OpenStreetMap
- Unduhan GPX 1.1 dengan elemen `<rte>` dan `<trk>`
- Tanpa akun, database, analytics, cookie, atau riwayat rute
- Validasi URL/redirect, body limit, timeout, rate limit, dan security headers

## Menjalankan lokal

Persyaratan: Node.js 20.9 atau lebih baru.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Buka `http://localhost:3000`.

Untuk development, provider publik OSM dapat digunakan dengan traffic ringan. Isi `OSM_SERVICE_CONTACT` dengan email operator yang valid sebelum deployment. Layanan publik FOSSGIS memiliki batas satu routing request per detik dan tidak menjamin SLA.

## Menjalankan dengan Docker

Salin konfigurasi environment, isi `OSM_SERVICE_CONTACT` dengan kontak operator yang valid, lalu bangun dan jalankan container:

```bash
cp .env.example .env
# Edit .env dan ganti OSM_SERVICE_CONTACT
docker compose up --build -d
docker compose port web 3000
```

Buka `http://localhost:11212`. Port host default `11212`; ubah `APP_PORT` dan `PUBLIC_APP_URL` di `.env` bila port tersebut sudah dipakai. Contoh custom port:

```bash
APP_PORT=8080 PUBLIC_APP_URL=http://localhost:8080 docker compose up --build -d
```

Cek status atau hentikan layanan dengan:

```bash
docker compose ps
docker compose logs -f web
docker compose down
```

Image memakai Next.js standalone output, dijalankan sebagai user non-root, tidak memakai volume persisten, dan tidak menyimpan secret di layer image. Nilai provider dibaca saat container dijalankan melalui `.env`; `.env` tetap di-ignore Git dan Docker build context.

## Environment

| Variable | Default | Keterangan |
| --- | --- | --- |
| `OSM_GEOCODING_PROVIDER` | `photon` | Format response: `photon` atau `nominatim` |
| `OSM_GEOCODING_URL` | `https://photon.komoot.io` | Base URL Photon, Nominatim, atau self-hosted |
| `OSM_ROUTING_URL` | `https://routing.openstreetmap.de/routed-bike` | Base URL server OSRM dengan profil sepeda |
| `OSM_CAR_ROUTING_URL` | `https://routing.openstreetmap.de/routed-car` | Base URL server OSRM untuk mobil |
| `OSM_MOTORCYCLE_ROUTING_URL` | `https://valhalla1.openstreetmap.de` | Valhalla motorcycle dengan preferensi tanpa tol/jalan utama |
| `OSM_FOOT_ROUTING_URL` | `https://routing.openstreetmap.de/routed-foot` | Base URL server OSRM untuk jalan kaki |
| `PUBLIC_APP_URL` | `http://localhost:3000` lokal / `:11212` Docker | URL publik untuk header Referer |
| `OSM_SERVICE_CONTACT` | - | Email operator; wajib pada deployment production |

Endpoint routing harus memakai profil sepeda. Nilai `OSM_ROUTING_URL` dipakai untuk membentuk:

```text
{OSM_ROUTING_URL}/route/v1/driving/{lon},{lat};{lon},{lat}
```

Kata `driving` adalah bagian protokol OSRM; profil sepeda berasal dari dataset server pada base URL tersebut.

Mode motor memakai Valhalla `costing=motorcycle` dengan preferensi `use_tolls=0`, menghindari track/jalan lingkungan, dan memberi prioritas tinggi pada jalan primer. Jika provider tidak menemukan rute dengan batasan ini, API mengembalikan error alih-alih diam-diam memilih jalan tol.

## Verifikasi

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Privasi

Aplikasi tidak menyimpan URL, koordinat, atau hasil rute. Request ditangani secara stateless dan dikirim ke penyedia berikut hanya saat diperlukan:

- Google Maps, bila pengguna memberi link pendek yang harus diresolusi
- Photon/OpenStreetMap (atau Nominatim) untuk nama lokasi
- OSRM/Valhalla/OpenStreetMap untuk geometri rute
- OpenStreetMap tile server dari browser untuk pratinjau

Penyedia tersebut dapat memiliki logging sendiri. Aplikasi harus menyediakan kebijakan privasi operasional yang menyebut URL produksi dan kontak operator sebelum publikasi.

## Batas layanan dan deployment

### Hasil tidak identik dengan garis Google Maps

Link Google Maps menyimpan koordinat endpoint, waypoint, dan mode perjalanan, tetapi versi share link biasa tidak menyimpan polyline lengkap rute. MapsToGPX mengambil koordinat tersebut lalu menghitung ulang dengan OpenStreetMap. Karena sumber data, pembaruan, lalu lintas, dan algoritma berbeda, jarak/ETA/jalur dapat berbeda dari Google Maps.

Jika kebutuhan utama adalah menyalin garis Google secara identik, perlu API Google Routes resmi dengan key/billing atau import GPX/KML yang sudah berisi track. Keduanya bukan layanan gratis tanpa batas dan sengaja tidak dipakai pada implementasi default.

Layanan komunitas tidak cocok untuk traffic tinggi atau penggunaan komersial yang bergantung penuh padanya. Untuk produksi berkapasitas tinggi:

1. Self-host OSRM dengan profil sepeda dan/atau Photon/Nominatim.
2. Ganti `OSM_ROUTING_URL`, `OSM_GEOCODING_URL`, dan `OSM_GEOCODING_PROVIDER`.
3. Gunakan distributed rate limiter dan antrean provider bersama untuk deployment multi-instance.
4. Pantau error/latency provider tanpa mencatat URL atau koordinat pengguna.
5. Pastikan atribusi OpenStreetMap dan tautan **Perbaiki peta** selalu terlihat.
6. Gunakan endpoint tile/provider yang sesuai kebijakan penggunaan.

Data OpenStreetMap tersedia di bawah ODbL. Tile dan routing provider dapat memiliki kebijakan terpisah yang harus dipatuhi.

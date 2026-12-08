"use client";

import dynamic from "next/dynamic";
import { FormEvent, useMemo, useState } from "react";
import type { ApiErrorBody, ConversionResult } from "@/lib/types";

const RouteMap = dynamic(() => import("@/components/route-map"), {
  ssr: false,
  loading: () => <div className="map-placeholder">Memuat peta…</div>,
});

const EXAMPLE_URL =
  "https://www.google.com/maps/dir/?api=1&origin=52.517037,13.38886&destination=52.52941,13.39763&travelmode=bicycling";

const MODE_LABELS = {
  bicycling: "Sepeda",
  driving: "Mobil",
  motorcycle: "Motor",
  walking: "Jalan kaki",
  transit: "Transportasi umum",
} as const;

function formatDistance(meters: number): string {
  if (meters < 1_000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1_000).toLocaleString("id-ID", {
    maximumFractionDigits: 1,
  })} km`;
}

function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) {
    return `${minutes} menit`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} jam ${rest} menit` : `${hours} jam`;
}

async function readApiError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as ApiErrorBody;
    return body.error.message;
  } catch {
    return "Server tidak dapat memproses rute saat ini.";
  }
}

export default function RouteConverter() {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<ConversionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const visibleInstructions = useMemo(
    () => result?.route.instructions.slice(0, 5) ?? [],
    [result],
  );

  async function convert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setResult(null);
    setIsLoading(true);

    try {
      const response = await fetch("/api/convert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      if (!response.ok) {
        throw new Error(await readApiError(response));
      }

      setResult((await response.json()) as ConversionResult);
    } catch (conversionError) {
      setError(
        conversionError instanceof Error
          ? conversionError.message
          : "Konversi rute gagal.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  function downloadGpx() {
    if (!result) {
      return;
    }

    const blob = new Blob([result.gpx], {
      type: "application/gpx+xml;charset=utf-8",
    });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = result.filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);
  }

  function reset() {
    setUrl("");
    setResult(null);
    setError(null);
  }

  return (
    <main>
      <section className="converter-shell" aria-labelledby="converter-title">
        <div className="intro">
          <span className="eyebrow">Google Maps → GPX</span>
          <h1 id="converter-title">
            Bawa rute sepedamu
            <br />
            <em>ke perangkat mana pun.</em>
          </h1>
          <p>
            Tempel link directions Google Maps. Mode perjalanan dibaca dari
            link, jalurnya dihitung ulang memakai data OpenStreetMap, lalu
            diekspor menjadi satu GPX berisi track dan route.
          </p>
        </div>

        <form className="convert-form" onSubmit={convert}>
          <label htmlFor="maps-url">Link rute Google Maps</label>
          <div className="input-row">
            <input
              id="maps-url"
              name="maps-url"
              type="url"
              inputMode="url"
              autoComplete="url"
              placeholder="https://www.google.com/maps/dir/..."
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              disabled={isLoading}
              required
            />
            <button className="primary-button" type="submit" disabled={isLoading}>
              {isLoading ? <span className="spinner" aria-hidden /> : "→"}
              <span>{isLoading ? "Menghitung..." : "Buat GPX"}</span>
            </button>
          </div>
          <div className="form-hint">
            <span>Gunakan menu Directions, bukan link lokasi tunggal.</span>
            <button
              className="text-button"
              type="button"
              onClick={() => setUrl(EXAMPLE_URL)}
              disabled={isLoading}
            >
              Coba contoh Berlin
            </button>
          </div>
        </form>

        {error ? (
          <div className="notice error-notice" role="alert">
            <strong>Rute belum dapat dibuat.</strong>
            <span>{error}</span>
          </div>
        ) : null}

        <div className="privacy-note">
          <span className="privacy-icon" aria-hidden>
            ✓
          </span>
          <p>
            Tanpa akun dan tanpa database. Aplikasi ini tidak menyimpan link
            atau rute; nama/koordinat dikirim ke layanan OpenStreetMap untuk
            geocoding dan routing.
          </p>
        </div>
      </section>

      {result ? (
        <section className="result-shell" aria-live="polite">
          <div className="result-heading">
            <div>
              <span className="eyebrow">Rute siap</span>
              <h2>
                {result.route.points[0].name}
                <span aria-hidden> → </span>
                {result.route.points.at(-1)?.name}
              </h2>
            </div>
            <button className="secondary-button" type="button" onClick={reset}>
              Buat rute lain
            </button>
          </div>

          <div className="notice recompute-notice">
            <strong>
              Mode Google: {MODE_LABELS[result.route.travelMode]}
            </strong>
            <span>
              Koordinat awal/tujuan diambil dari Google Maps, tetapi garis
              rute dihitung ulang oleh OpenStreetMap. Jarak, ETA, dan jalur
              dapat berbeda dari Google karena data peta, lalu lintas, serta
              algoritma routing tidak sama.
            </span>
            {result.route.travelMode === "motorcycle" ? (
              <span>
                Profil motor disetel untuk menghindari tol dan jalan track,
                memberi prioritas jalan primer/jalan utama, lalu memakai
                akses lokal hanya jika diperlukan dekat origin atau tujuan.
              </span>
            ) : null}
          </div>

          <div className="map-card">
            <RouteMap route={result.route} />
          </div>

          <div className="result-grid">
            <div className="summary-card">
              <div className="metric">
                <span>Jarak</span>
                <strong>{formatDistance(result.route.distanceMeters)}</strong>
              </div>
              <div className="metric">
                <span>Estimasi</span>
                <strong>{formatDuration(result.route.durationSeconds)}</strong>
              </div>
              <div className="metric">
                <span>Mode</span>
                <strong>{MODE_LABELS[result.route.travelMode]}</strong>
              </div>
              <button
                className="download-button"
                type="button"
                onClick={downloadGpx}
              >
                <span aria-hidden>↓</span>
                Unduh {result.filename}
              </button>
            </div>

            <div className="details-card">
              <h3>Petunjuk awal</h3>
              {visibleInstructions.length ? (
                <ol>
                  {visibleInstructions.map((instruction, index) => (
                    <li key={`${instruction.coordinate.lat}-${index}`}>
                      <span>{index + 1}</span>
                      <div>
                        <strong>{instruction.name}</strong>
                        <small>
                          {formatDistance(instruction.distanceMeters)}
                        </small>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>Petunjuk rinci tidak tersedia untuk rute ini.</p>
              )}
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}

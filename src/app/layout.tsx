import type { Metadata } from "next";
import Link from "next/link";
import "leaflet/dist/leaflet.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "MapsToGPX — Rute sepeda dari Google Maps ke GPX",
  description:
    "Ubah link rute sepeda Google Maps menjadi GPX gratis menggunakan data dan routing OpenStreetMap.",
  applicationName: "MapsToGPX",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const operatorContact = process.env.OSM_SERVICE_CONTACT;

  return (
    <html lang="id">
      <body>
        <div className="site-frame">
          <header className="site-header">
            <Link className="brand" href="/" aria-label="MapsToGPX beranda">
              <span className="brand-mark" aria-hidden>
                ↗
              </span>
              MapsTo<span>GPX</span>
            </Link>
            <span className="header-note">Publik · gratis · tanpa login</span>
          </header>
          {children}
          <footer>
            <span>MapsToGPX</span>
            <p>
              Routing dan peta memakai{" "}
              <a href="https://www.openstreetmap.org/copyright">
                OpenStreetMap
              </a>
              .{" "}
              <a href="https://www.openstreetmap.org/fixthemap">
                Perbaiki peta
              </a>
              .
              {operatorContact ? (
                <>
                  {" "}
                  Kontak operator:{" "}
                  <a href={`mailto:${operatorContact}`}>{operatorContact}</a>.
                </>
              ) : null}
            </p>
          </footer>
        </div>
      </body>
    </html>
  );
}

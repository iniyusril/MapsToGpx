import { describe, expect, it } from "vitest";
import { buildGpx, buildGpxFilename, escapeXml } from "@/lib/gpx";
import type { BikeRoute } from "@/lib/types";

const route: BikeRoute = {
  points: [
    { name: "Awal & Pusat", lat: -6.175, lon: 106.827 },
    { name: "Tujuan <Utara>", lat: -6.12, lon: 106.85 },
  ],
  track: [
    { lat: -6.175, lon: 106.827 },
    { lat: -6.15, lon: 106.84 },
    { lat: -6.12, lon: 106.85 },
  ],
  instructions: [],
  distanceMeters: 8500,
  durationSeconds: 2100,
  travelMode: "bicycling",
};

describe("GPX serialization", () => {
  it("writes route, track, metadata, and escaped names", () => {
    const gpx = buildGpx(route, {
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    });

    expect(gpx).toContain(
      '<gpx version="1.1" creator="MapsToGpx"',
    );
    expect(gpx).toContain("<rte>");
    expect(gpx).toContain("<trk>");
    expect(gpx).toContain("Awal &amp; Pusat");
    expect(gpx).toContain("Tujuan &lt;Utara&gt;");
    expect(gpx.match(/<trkpt /g)).toHaveLength(3);
    expect(gpx).toContain("<time>2026-01-01T00:00:00.000Z</time>");
  });

  it("creates a safe filename", () => {
    expect(buildGpxFilename(route)).toBe(
      "awal-pusat-ke-tujuan-utara-sepeda.gpx",
    );
  });

  it("escapes all XML control characters used in attributes and text", () => {
    expect(escapeXml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&apos;");
  });

  it("rejects invalid coordinates", () => {
    expect(() =>
      buildGpx({
        ...route,
        track: [
          { lat: 91, lon: 106.827 },
          { lat: -6.12, lon: 106.85 },
        ],
      }),
    ).toThrowError(/outside the supported range/);
  });
});

import type { BikeRoute } from "@/lib/types";

const GPX_HEADER =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<gpx version="1.1" creator="MapsToGpx" xmlns="http://www.topografix.com/GPX/1/1" ' +
  'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
  'xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">';

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function coordinateAttributes(lat: number, lon: number): string {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    throw new TypeError("GPX coordinate is outside the supported range.");
  }

  return `lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}"`;
}

export function buildGpx(
  route: BikeRoute,
  options: { createdAt?: Date; title?: string } = {},
): string {
  if (route.points.length < 2 || route.track.length < 2) {
    throw new TypeError("A GPX route needs at least two route and track points.");
  }

  const createdAt = options.createdAt ?? new Date();
  const title =
    options.title ||
    `${route.points[0].name} to ${route.points.at(-1)!.name}`;
  const routePoints = route.points
    .map(
      (point, index) =>
        `      <rtept ${coordinateAttributes(point.lat, point.lon)}>` +
        `<name>${escapeXml(point.name || `Point ${index + 1}`)}</name>` +
        `</rtept>`,
    )
    .join("\n");
  const trackPoints = route.track
    .map(
      (point) =>
        `        <trkpt ${coordinateAttributes(point.lat, point.lon)} />`,
    )
    .join("\n");

  return [
    GPX_HEADER,
    "  <metadata>",
    `    <name>${escapeXml(title)}</name>`,
    `    <time>${createdAt.toISOString()}</time>`,
    `    <desc>Rute ${route.travelMode} dihitung ulang dari data OpenStreetMap; hasil dapat berbeda dari Google Maps.</desc>`,
    "  </metadata>",
    "  <rte>",
    `    <name>${escapeXml(title)}</name>`,
    routePoints,
    "  </rte>",
    "  <trk>",
    `    <name>${escapeXml(title)}</name>`,
    "    <trkseg>",
    trackPoints,
    "    </trkseg>",
    "  </trk>",
    "</gpx>",
    "",
  ].join("\n");
}

export function buildGpxFilename(route: BikeRoute): string {
  const simplify = (value: string) =>
    value
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 42);

  const start = simplify(route.points[0]?.name || "awal") || "awal";
  const end = simplify(route.points.at(-1)?.name || "tujuan") || "tujuan";
  const suffix =
    route.travelMode === "motorcycle"
      ? "motor"
      : route.travelMode === "driving"
        ? "mobil"
        : route.travelMode === "walking"
          ? "jalan-kaki"
          : "sepeda";
  return `${start}-ke-${end}-${suffix}.gpx`;
}

import { AppError, isAbortError } from "@/lib/app-error";
import type { ParsedRoute, TravelMode } from "@/lib/types";

const MAX_LOCATIONS = 10;
const COORDINATE_PATTERN =
  /^\s*(-?(?:\d{1,2})(?:\.\d+)?)\s*,\s*(-?(?:\d{1,3})(?:\.\d+)?)\s*$/;
const GOOGLE_DOMAIN_PATTERN =
  /^(?:www\.)?google\.(?:com|[a-z]{2,3}|com\.[a-z]{2}|co\.[a-z]{2})$/i;
const GOOGLE_MAPS_DOMAIN_PATTERN =
  /^maps\.google\.(?:com|[a-z]{2,3}|com\.[a-z]{2}|co\.[a-z]{2})$/i;

export interface CoordinateText {
  lat: number;
  lon: number;
}

export function isAllowedGoogleHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "maps.app.goo.gl" ||
    host === "goo.gl" ||
    GOOGLE_DOMAIN_PATTERN.test(host) ||
    GOOGLE_MAPS_DOMAIN_PATTERN.test(host)
  );
}

function asHttpUrl(value: string): URL {
  const trimmed = value.trim();
  const candidate = /^(?:https?:)?\/\//i.test(trimmed)
    ? trimmed.startsWith("//")
      ? `https:${trimmed}`
      : trimmed
    : `https://${trimmed}`;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new AppError(
      "INVALID_URL",
      "URL Google Maps tidak valid. Tempel link rute dari menu Bagikan.",
    );
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new AppError(
      "INVALID_URL_PROTOCOL",
      "Hanya URL HTTP atau HTTPS yang dapat diproses.",
    );
  }

  if (!isAllowedGoogleHost(url.hostname)) {
    throw new AppError(
      "UNSUPPORTED_MAPS_HOST",
      "Host URL tidak didukung. Gunakan link Google Maps yang dimulai dengan google.com atau maps.app.goo.gl.",
    );
  }

  return url;
}

export function normalizeGoogleMapsUrl(value: string): URL {
  return asHttpUrl(value);
}

export function parseCoordinateText(value: string): CoordinateText | null {
  const match = COORDINATE_PATTERN.exec(value);
  if (!match) {
    return null;
  }

  const lat = Number(match[1]);
  const lon = Number(match[2]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return null;
  }

  return { lat, lon };
}

function decodeRoutePart(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " ")).trim();
  } catch {
    throw new AppError(
      "INVALID_ROUTE_ENCODING",
      "URL mengandung encoding rute yang tidak valid.",
    );
  }
}

function splitWaypoints(value: string | null): string[] {
  if (!value) {
    return [];
  }

  return value
    .split("|")
    .map((item) => decodeRoutePart(item))
    .filter(Boolean);
}

function isRouteMetadataPart(value: string): boolean {
  return (
    value.startsWith("@") ||
    value.startsWith("data=") ||
    value.startsWith("!") ||
    /^-?\d+(?:\.\d+)?z$/i.test(value)
  );
}

function parseDirectionsPath(pathname: string): string[] {
  const segments = pathname.split("/").filter(Boolean);
  const directionIndex = segments.findIndex(
    (segment) => segment.toLowerCase() === "dir",
  );

  if (directionIndex < 0) {
    return [];
  }

  return segments
    .slice(directionIndex + 1)
    .map(decodeRoutePart)
    .filter(
      (part) =>
        Boolean(part) &&
        !isRouteMetadataPart(part) &&
        part.toLowerCase() !== "am=t",
    );
}

function parseDirectionsCoordinates(pathname: string): string[] {
  const decoded = decodeRoutePart(pathname);
  const coordinates: string[] = [];
  const coordinatePairPattern =
    /!2m2!1d(-?\d+(?:\.\d+)?)!2d(-?\d+(?:\.\d+)?)/gi;

  for (const match of decoded.matchAll(coordinatePairPattern)) {
    const lon = Number(match[1]);
    const lat = Number(match[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      lat >= -90 &&
      lat <= 90 &&
      lon >= -180 &&
      lon <= 180
    ) {
      coordinates.push(`${lat},${lon}`);
    }
  }

  return coordinates;
}

function parseTravelMode(url: URL): TravelMode {
  const queryMode = url.searchParams.get("travelmode")?.toLowerCase();
  if (queryMode === "bicycling" || queryMode === "bicycle") {
    return "bicycling";
  }
  if (
    queryMode === "motorcycle" ||
    queryMode === "motorcycling" ||
    queryMode === "two_wheeler"
  ) {
    return "motorcycle";
  }
  if (queryMode === "walking") {
    return "walking";
  }
  if (queryMode === "transit") {
    return "transit";
  }
  if (queryMode === "driving") {
    return "driving";
  }

  const pathMode = /!3e(\d+)(?:!|\/|$)/i.exec(url.pathname);
  switch (pathMode?.[1]) {
    case "1":
      return "bicycling";
    case "2":
      return "walking";
    case "3":
      return "transit";
    case "9":
      return "motorcycle";
    default:
      return "driving";
  }
}

function validateLocationCount(locations: string[]): string[] {
  const filtered = locations.map((location) => location.trim()).filter(Boolean);

  if (filtered.length < 2) {
    throw new AppError(
      "MISSING_ROUTE",
      "Link ini tidak mengandung titik awal dan tujuan. Buat directions Google Maps lalu salin link rutenya.",
    );
  }

  if (filtered.length > MAX_LOCATIONS) {
    throw new AppError(
      "TOO_MANY_LOCATIONS",
      `Rute terlalu banyak titik. Maksimum yang didukung adalah ${MAX_LOCATIONS} lokasi.`,
    );
  }

  if (
    filtered.some((location) =>
      /^(?:current location|lokasi saya|my location)$/i.test(location),
    )
  ) {
    throw new AppError(
      "CURRENT_LOCATION_UNSUPPORTED",
      "“Lokasi saat ini” tidak tersimpan di link. Pilih lokasi awal yang bernama atau berupa koordinat.",
    );
  }

  return filtered;
}

export function parseGoogleMapsUrl(value: string): ParsedRoute {
  const url = asHttpUrl(value);
  const origin = url.searchParams.get("origin");
  const destination = url.searchParams.get("destination");
  let locations: string[] = [];

  if (origin && destination) {
    locations = [
      decodeRoutePart(origin),
      ...splitWaypoints(
        url.searchParams.get("waypoints") ??
          url.searchParams.get("waypoint"),
      ),
      decodeRoutePart(destination),
    ];
  } else {
    const dataCoordinates = parseDirectionsCoordinates(url.pathname);
    locations =
      dataCoordinates.length >= 2
        ? dataCoordinates
        : parseDirectionsPath(url.pathname);
  }

  return {
    sourceUrl: url.toString(),
    locations: validateLocationCount(locations),
    travelMode: parseTravelMode(url),
  };
}

export async function resolveGoogleMapsUrl(
  value: string,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  let current = asHttpUrl(value);

  for (let redirects = 0; redirects < 5; redirects += 1) {
    const isShortLink =
      current.hostname === "maps.app.goo.gl" ||
      current.hostname === "goo.gl";

    if (!isShortLink) {
      return current.toString();
    }

    let response: Response;
    try {
      response = await fetcher(current, {
        method: "HEAD",
        redirect: "manual",
        signal: AbortSignal.timeout(8_000),
        headers: {
          "user-agent": process.env.OSM_SERVICE_CONTACT
            ? `MapsToGpx/1.0 (${process.env.OSM_SERVICE_CONTACT})`
            : "MapsToGpx/1.0 (contact configuration required)",
          accept: "text/html",
        },
      });
    } catch (error) {
      if (isAbortError(error)) {
        throw new AppError(
          "MAPS_LINK_TIMEOUT",
          "Google Maps terlalu lama merespons. Coba lagi atau gunakan link panjang.",
          504,
          error,
        );
      }

      throw new AppError(
        "MAPS_LINK_FAILED",
        "Link pendek Google Maps tidak dapat dibuka saat ini.",
        502,
        error,
      );
    }

    const location = response.headers.get("location");
    if (!location || response.status >= 400) {
      throw new AppError(
        "MAPS_LINK_UNRESOLVABLE",
        "Link pendek tidak dapat dikembangkan menjadi rute Google Maps.",
        422,
      );
    }

    current = asHttpUrl(new URL(location, current).toString());
  }

  throw new AppError(
    "TOO_MANY_REDIRECTS",
    "Link Google Maps memiliki terlalu banyak redirect.",
    422,
  );
}

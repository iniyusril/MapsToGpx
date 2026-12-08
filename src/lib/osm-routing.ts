import { AppError, isAbortError } from "@/lib/app-error";
import { parseCoordinateText } from "@/lib/google-maps-url";
import { withProviderThrottle } from "@/lib/provider-throttle";
import type {
  BikeRoute,
  Coordinate,
  RoutePoint,
  TravelMode,
  TurnInstruction,
} from "@/lib/types";

const DEFAULT_GEOCODING_URL = "https://photon.komoot.io";
const DEFAULT_ROUTING_URL =
  "https://routing.openstreetmap.de/routed-bike";
const DEFAULT_CAR_ROUTING_URL =
  "https://routing.openstreetmap.de/routed-car";
const DEFAULT_FOOT_ROUTING_URL =
  "https://routing.openstreetmap.de/routed-foot";
const DEFAULT_MOTORCYCLE_ROUTING_URL =
  "https://valhalla1.openstreetmap.de";
const PROVIDER_TIMEOUT_MS = 15_000;

export type GeocodingProvider = "photon" | "nominatim";

interface NominatimResult {
  lat: string;
  lon: string;
  display_name?: string;
}

interface OsrmStep {
  name?: string;
  distance: number;
  duration: number;
  maneuver?: {
    location?: [number, number];
    type?: string;
  };
}

interface OsrmRouteResponse {
  code: string;
  message?: string;
  routes?: Array<{
    distance: number;
    duration: number;
    geometry: {
      type: string;
      coordinates: Array<[number, number]>;
    };
    legs: Array<{
      steps: OsrmStep[];
    }>;
  }>;
  waypoints?: Array<{
    location: [number, number];
    name?: string;
  }>;
}

interface ValhallaRouteResponse {
  error?: string;
  error_code?: number;
  trip?: {
    locations: Array<{
      lat: number;
      lon: number;
    }>;
    legs: Array<{
      shape: string;
      maneuvers: Array<{
        type: number;
        instruction?: string;
        time: number;
        length: number;
        begin_shape_index: number;
      }>;
    }>;
    summary: {
      length: number;
      time: number;
    };
  };
}

function serviceHeaders(): HeadersInit {
  const contact =
    process.env.OSM_SERVICE_CONTACT || "development-contact-not-configured";
  return {
    accept: "application/json",
    "user-agent": `MapsToGpx/1.0 (${contact})`,
    referer: process.env.PUBLIC_APP_URL || "http://localhost:3000",
  };
}

function providerBaseUrl(value: string, fallback: string): URL {
  try {
    const url = new URL(value || fallback);
    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("Unsupported provider protocol");
    }
    return url;
  } catch (error) {
    throw new AppError(
      "INVALID_PROVIDER_CONFIG",
      "Konfigurasi layanan OpenStreetMap tidak valid.",
      500,
      error,
    );
  }
}

async function providerFetch(
  url: URL,
  providerName: "geocoding" | "routing",
  fetcher: typeof fetch,
  init: RequestInit = {},
): Promise<Response> {
  return withProviderThrottle(async () => {
    try {
      const headers = new Headers(serviceHeaders());
      const requestHeaders = new Headers(init.headers);
      requestHeaders.forEach((value, key) => headers.set(key, value));
      return await fetcher(url, {
        ...init,
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        headers,
      });
    } catch (error) {
      if (isAbortError(error)) {
        throw new AppError(
          "PROVIDER_TIMEOUT",
          `Layanan ${providerName} OpenStreetMap terlalu lama merespons.`,
          504,
          error,
        );
      }

      throw new AppError(
        "PROVIDER_UNAVAILABLE",
        `Layanan ${providerName} OpenStreetMap tidak dapat dihubungi.`,
        502,
        error,
      );
    }
  });
}

function assertProviderResponse(
  response: Response,
  providerName: "geocoding" | "routing",
): void {
  if (response.status === 429) {
    throw new AppError(
      "PROVIDER_RATE_LIMITED",
      `Layanan ${providerName} OpenStreetMap sedang membatasi request. Coba kembali beberapa saat lagi.`,
      429,
    );
  }

  if (!response.ok) {
    throw new AppError(
      "PROVIDER_ERROR",
      `Layanan ${providerName} OpenStreetMap sedang bermasalah.`,
      502,
    );
  }
}

function isCoordinate(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    Number.isFinite(Number(value[0])) &&
    Number.isFinite(Number(value[1]))
  );
}

export async function geocodeLocation(
  location: string,
  options: {
    fetcher?: typeof fetch;
    geocodingUrl?: string;
    geocodingProvider?: GeocodingProvider;
  } = {},
): Promise<RoutePoint> {
  const directCoordinate = parseCoordinateText(location);
  if (directCoordinate) {
    return { ...directCoordinate, name: location };
  }

  const baseUrl = providerBaseUrl(
    options.geocodingUrl || process.env.OSM_GEOCODING_URL || "",
    DEFAULT_GEOCODING_URL,
  );
  const configuredProvider =
    options.geocodingProvider || process.env.OSM_GEOCODING_PROVIDER || "photon";
  if (configuredProvider !== "photon" && configuredProvider !== "nominatim") {
    throw new AppError(
      "INVALID_PROVIDER_CONFIG",
      "OSM_GEOCODING_PROVIDER harus bernilai photon atau nominatim.",
      500,
    );
  }
  const provider = configuredProvider;
  const endpoint = provider === "photon" ? "api/" : "search";
  const url = new URL(
    `${baseUrl.toString().replace(/\/$/, "")}/${endpoint}`,
  );
  url.searchParams.set("q", location);
  url.searchParams.set("limit", "1");
  if (provider === "nominatim") {
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "0");
  }

  const response = await providerFetch(
    url,
    "geocoding",
    options.fetcher || fetch,
  );
  assertProviderResponse(response, "geocoding");

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    throw new AppError(
      "INVALID_GEOCODING_RESPONSE",
      "Jawaban layanan pencarian lokasi OpenStreetMap tidak dapat dibaca.",
      502,
      error,
    );
  }

  let lat: number;
  let lon: number;
  let displayName = location;

  if (
    provider === "photon" &&
    typeof payload === "object" &&
    payload !== null &&
    "features" in payload &&
    Array.isArray(payload.features) &&
    payload.features.length > 0
  ) {
    const feature = payload.features[0] as {
      geometry?: { coordinates?: unknown };
      properties?: Record<string, unknown>;
    };
    const coordinates = feature.geometry?.coordinates;
    if (!isCoordinate(coordinates)) {
      throw new AppError(
        "INVALID_GEOCODING_RESPONSE",
        "Jawaban layanan pencarian lokasi tidak berisi koordinat yang valid.",
        502,
      );
    }
    [lon, lat] = coordinates;
    const placeName = feature.properties
      ? [
          feature.properties.name,
          feature.properties.street,
          feature.properties.city,
          feature.properties.country,
        ]
          .filter((part): part is string => typeof part === "string" && Boolean(part))
          .join(", ")
      : "";
    displayName = placeName || location;
  } else if (
    provider === "nominatim" &&
    Array.isArray(payload) &&
    payload.length > 0
  ) {
    const first = payload[0] as Partial<NominatimResult>;
    lat = Number(first.lat);
    lon = Number(first.lon);
    if (typeof first.display_name === "string" && first.display_name) {
      displayName = first.display_name;
    }
  } else {
    throw new AppError(
      "LOCATION_NOT_FOUND",
      `Lokasi “${location}” tidak ditemukan. Tambahkan kota/negara atau gunakan koordinat dari Google Maps.`,
      422,
    );
  }

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    throw new AppError(
      "INVALID_GEOCODING_RESPONSE",
      "Jawaban layanan pencarian lokasi tidak berisi koordinat yang valid.",
      502,
    );
  }

  return {
    lat,
    lon,
    name: displayName,
  };
}

export async function resolveRouteLocations(
  locations: string[],
  options: {
    fetcher?: typeof fetch;
    geocodingUrl?: string;
    geocodingProvider?: GeocodingProvider;
  } = {},
): Promise<RoutePoint[]> {
  const resolved: RoutePoint[] = [];
  for (const location of locations) {
    resolved.push(await geocodeLocation(location, options));
  }
  return resolved;
}

function toInstructions(route: NonNullable<OsrmRouteResponse["routes"]>[0]) {
  const instructions: TurnInstruction[] = [];
  for (const leg of route.legs) {
    for (const step of leg.steps) {
      const coordinate = step.maneuver?.location;
      if (!isCoordinate(coordinate)) {
        continue;
      }
      instructions.push({
        name: step.name || "Jalan tanpa nama",
        coordinate: { lon: coordinate[0], lat: coordinate[1] },
        distanceMeters: step.distance,
        durationSeconds: step.duration,
        maneuver: step.maneuver?.type || "continue",
      });
    }
  }
  return instructions;
}

export async function routeBicycle(
  points: RoutePoint[],
  options: {
    fetcher?: typeof fetch;
    routingUrl?: string;
  } = {},
): Promise<BikeRoute> {
  return routeByTravelMode(points, "bicycling", options);
}

export async function routeByTravelMode(
  points: RoutePoint[],
  travelMode: TravelMode,
  options: {
    fetcher?: typeof fetch;
    routingUrl?: string;
  } = {},
): Promise<BikeRoute> {
  if (points.length < 2) {
    throw new AppError(
      "INSUFFICIENT_ROUTE_POINTS",
      "Setidaknya dua koordinat diperlukan untuk membuat rute.",
    );
  }

  if (travelMode === "transit") {
    throw new AppError(
      "TRANSIT_ROUTE_UNSUPPORTED",
      "Link menggunakan transportasi umum. Mode ini tidak dapat diekspor menjadi satu rute jalan GPX.",
      422,
    );
  }

  if (travelMode === "motorcycle") {
    return routeMotorcycle(points, options);
  }

  const defaultRoutingUrl =
    travelMode === "bicycling"
      ? DEFAULT_ROUTING_URL
      : travelMode === "walking"
        ? DEFAULT_FOOT_ROUTING_URL
        : DEFAULT_CAR_ROUTING_URL;
  const configuredRoutingUrl =
    travelMode === "bicycling"
      ? process.env.OSM_BICYCLE_ROUTING_URL || process.env.OSM_ROUTING_URL
      : travelMode === "walking"
        ? process.env.OSM_FOOT_ROUTING_URL
        : process.env.OSM_CAR_ROUTING_URL;
  const baseUrl = providerBaseUrl(
    options.routingUrl || configuredRoutingUrl || "",
    defaultRoutingUrl,
  );
  const coordinatePath = points
    .map(({ lon, lat }) => `${lon.toFixed(7)},${lat.toFixed(7)}`)
    .join(";");
  const url = new URL(
    `${baseUrl.toString().replace(/\/$/, "")}/route/v1/driving/${coordinatePath}`,
  );
  url.searchParams.set("overview", "full");
  url.searchParams.set("geometries", "geojson");
  url.searchParams.set("steps", "true");
  url.searchParams.set("alternatives", "false");
  url.searchParams.set("generate_hints", "false");

  const response = await providerFetch(
    url,
    "routing",
    options.fetcher || fetch,
  );
  assertProviderResponse(response, "routing");

  let payload: OsrmRouteResponse;
  try {
    payload = (await response.json()) as OsrmRouteResponse;
  } catch (error) {
    throw new AppError(
      "INVALID_ROUTING_RESPONSE",
      "Jawaban layanan routing OpenStreetMap tidak dapat dibaca.",
      502,
      error,
    );
  }

  if (payload.code !== "Ok" || !payload.routes?.[0]) {
    const noRoute = payload.code === "NoRoute";
    throw new AppError(
      noRoute ? "NO_BICYCLE_ROUTE" : "ROUTING_FAILED",
      noRoute
        ? `Rute ${travelMode} tidak ditemukan untuk titik-titik tersebut.`
        : "Layanan routing tidak dapat menghitung rute ini.",
      422,
    );
  }

  const selectedRoute = payload.routes[0];
  if (
    selectedRoute.geometry?.type !== "LineString" ||
    !Array.isArray(selectedRoute.geometry.coordinates) ||
    selectedRoute.geometry.coordinates.length < 2 ||
    selectedRoute.geometry.coordinates.some((coordinate) => !isCoordinate(coordinate))
  ) {
    throw new AppError(
      "INVALID_ROUTING_RESPONSE",
      "Layanan routing tidak mengembalikan geometri rute yang valid.",
      502,
    );
  }

  const snappedPoints = points.map((point, index): RoutePoint => {
    const waypoint = payload.waypoints?.[index]?.location;
    if (isCoordinate(waypoint)) {
      return { ...point, lon: waypoint[0], lat: waypoint[1] };
    }
    return point;
  });
  const track: Coordinate[] = selectedRoute.geometry.coordinates.map(
    ([lon, lat]) => ({ lon, lat }),
  );

  return {
    points: snappedPoints,
    track,
    instructions: toInstructions(selectedRoute),
    distanceMeters: selectedRoute.distance,
    durationSeconds: selectedRoute.duration,
    travelMode,
  };
}

export function decodeValhallaPolyline(
  encoded: string,
  precision = 1_000_000,
): Coordinate[] {
  const coordinates: Coordinate[] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;

  while (index < encoded.length) {
    let byteValue = 0;
    let shift = 0;
    let result = 0;
    do {
      if (index >= encoded.length) {
        throw new AppError(
          "INVALID_ROUTING_RESPONSE",
          "Geometri rute Valhalla terpotong.",
          502,
        );
      }
      byteValue = encoded.charCodeAt(index) - 63;
      index += 1;
      result |= (byteValue & 0x1f) << shift;
      shift += 5;
    } while (byteValue >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      if (index >= encoded.length) {
        throw new AppError(
          "INVALID_ROUTING_RESPONSE",
          "Geometri rute Valhalla terpotong.",
          502,
        );
      }
      byteValue = encoded.charCodeAt(index) - 63;
      index += 1;
      result |= (byteValue & 0x1f) << shift;
      shift += 5;
    } while (byteValue >= 0x20);
    lon += result & 1 ? ~(result >> 1) : result >> 1;

    coordinates.push({ lat: lat / precision, lon: lon / precision });
  }

  return coordinates;
}

async function routeMotorcycle(
  points: RoutePoint[],
  options: {
    fetcher?: typeof fetch;
    routingUrl?: string;
  },
): Promise<BikeRoute> {
  const baseUrl = providerBaseUrl(
    options.routingUrl ||
      process.env.OSM_MOTORCYCLE_ROUTING_URL ||
      "",
    DEFAULT_MOTORCYCLE_ROUTING_URL,
  );
  const url = new URL(
    `${baseUrl.toString().replace(/\/$/, "")}/route`,
  );
  const body = {
    locations: points.map(({ lat, lon }) => ({
      lat,
      lon,
      type: "break",
    })),
    costing: "motorcycle",
    costing_options: {
      motorcycle: {
        use_tolls: 0,
        use_ferry: 0,
        use_highways: 0.8,
        use_primary: 1,
        use_tracks: 0,
        use_living_streets: 0.1,
      },
    },
    directions_options: {
      units: "kilometers",
      language: "id-ID",
    },
  };
  const response = await providerFetch(
    url,
    "routing",
    options.fetcher || fetch,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  assertProviderResponse(response, "routing");

  let payload: ValhallaRouteResponse;
  try {
    payload = (await response.json()) as ValhallaRouteResponse;
  } catch (error) {
    throw new AppError(
      "INVALID_ROUTING_RESPONSE",
      "Jawaban layanan routing motor OpenStreetMap tidak dapat dibaca.",
      502,
      error,
    );
  }

  if (!payload.trip?.legs.length) {
    throw new AppError(
      "NO_MOTORCYCLE_ROUTE",
      "Rute motor tanpa tol dan jalan kecil tidak ditemukan untuk titik-titik tersebut.",
      payload.error_code === 171 ? 422 : 502,
    );
  }

  const track = payload.trip.legs.flatMap((leg, legIndex) => {
    const coordinates = decodeValhallaPolyline(leg.shape);
    if (legIndex > 0 && coordinates.length > 0) {
      return coordinates.slice(1);
    }
    return coordinates;
  });
  if (track.length < 2) {
    throw new AppError(
      "INVALID_ROUTING_RESPONSE",
      "Layanan routing motor tidak mengembalikan geometri rute yang valid.",
      502,
    );
  }
  if (
    track.some(
      ({ lat, lon }) =>
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        lat < -90 ||
        lat > 90 ||
        lon < -180 ||
        lon > 180,
    )
  ) {
    throw new AppError(
      "INVALID_ROUTING_RESPONSE",
      "Layanan routing motor mengembalikan koordinat di luar rentang peta.",
      502,
    );
  }

  const instructions = payload.trip.legs.flatMap((leg) =>
    leg.maneuvers
      .map((maneuver) => {
        const legTrack = decodeValhallaPolyline(leg.shape);
        const coordinate = legTrack[maneuver.begin_shape_index];
        if (!coordinate) {
          return null;
        }
        return {
          name: maneuver.instruction || "Jalan tanpa nama",
          coordinate,
          distanceMeters: maneuver.length * 1_000,
          durationSeconds: maneuver.time,
          maneuver: String(maneuver.type),
        };
      })
      .filter((instruction): instruction is TurnInstruction => Boolean(instruction)),
  );
  const snappedPoints = points.map((point, index) => {
    const location = payload.trip?.locations[index];
    return location
      ? { ...point, lat: location.lat, lon: location.lon }
      : point;
  });

  return {
    points: snappedPoints,
    track,
    instructions,
    distanceMeters: payload.trip.summary.length * 1_000,
    durationSeconds: payload.trip.summary.time,
    travelMode: "motorcycle",
  };
}

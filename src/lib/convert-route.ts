import { AppError } from "@/lib/app-error";
import { buildGpx, buildGpxFilename } from "@/lib/gpx";
import {
  parseGoogleMapsUrl,
  resolveGoogleMapsUrl,
} from "@/lib/google-maps-url";
import { resolveRouteLocations, routeByTravelMode } from "@/lib/osm-routing";
import type { GeocodingProvider } from "@/lib/osm-routing";
import type { ConversionResult } from "@/lib/types";

export async function convertGoogleMapsRoute(
  googleMapsUrl: string,
  options: {
    fetcher?: typeof fetch;
    geocodingUrl?: string;
    geocodingProvider?: GeocodingProvider;
    routingUrl?: string;
  } = {},
): Promise<ConversionResult> {
  const fetcher = options.fetcher || fetch;
  const expandedUrl = await resolveGoogleMapsUrl(googleMapsUrl, fetcher);
  const parsedRoute = parseGoogleMapsUrl(expandedUrl);
  const points = await resolveRouteLocations(parsedRoute.locations, {
    fetcher,
    geocodingUrl: options.geocodingUrl,
    geocodingProvider: options.geocodingProvider,
  });
  const route = await routeByTravelMode(points, parsedRoute.travelMode, {
    fetcher,
    routingUrl: options.routingUrl,
  });

  if (!Number.isFinite(route.distanceMeters) || route.distanceMeters <= 0) {
    throw new AppError(
      "INVALID_ROUTE_DISTANCE",
      "Layanan routing menghasilkan jarak yang tidak valid.",
      502,
    );
  }

  return {
    route,
    gpx: buildGpx(route),
    filename: buildGpxFilename(route),
  };
}

import { afterEach, describe, expect, it } from "vitest";
import {
  geocodeLocation,
  routeBicycle,
  routeByTravelMode,
  decodeValhallaPolyline,
} from "@/lib/osm-routing";
import { resetProviderThrottleForTests } from "@/lib/provider-throttle";

afterEach(() => {
  resetProviderThrottleForTests();
});

describe("OpenStreetMap providers", () => {
  it("resolves coordinate strings without an external request", async () => {
    const fetcher = async () => {
      throw new Error("fetch must not run");
    };

    await expect(
      geocodeLocation("-6.175392, 106.827153", { fetcher }),
    ).resolves.toEqual({
      name: "-6.175392, 106.827153",
      lat: -6.175392,
      lon: 106.827153,
    });
  });

  it("normalizes an OSRM bicycle route", async () => {
    const fetcher = async (input: URL | RequestInfo) => {
      expect(input.toString()).toContain("/routed-bike/route/v1/driving/");

      return Response.json({
        code: "Ok",
        routes: [
          {
            distance: 2400,
            duration: 660,
            geometry: {
              type: "LineString",
              coordinates: [
                [106.8271, -6.1753],
                [106.84, -6.15],
                [106.85, -6.12],
              ],
            },
            legs: [
              {
                steps: [
                  {
                    name: "Jalan Merdeka",
                    distance: 2400,
                    duration: 660,
                    maneuver: {
                      location: [106.8271, -6.1753],
                      type: "depart",
                    },
                  },
                ],
              },
            ],
          },
        ],
        waypoints: [
          { location: [106.8271, -6.1753], name: "Awal" },
          { location: [106.85, -6.12], name: "Tujuan" },
        ],
      });
    };

    const route = await routeBicycle(
      [
        { name: "Awal", lat: -6.175, lon: 106.827 },
        { name: "Tujuan", lat: -6.12, lon: 106.85 },
      ],
      { fetcher },
    );

    expect(route.distanceMeters).toBe(2400);
    expect(route.track).toHaveLength(3);
    expect(route.instructions[0].name).toBe("Jalan Merdeka");
    expect(route.points[0].lat).toBe(-6.1753);
    expect(route.travelMode).toBe("bicycling");
  });

  it("uses the OSM road profile for motorcycle links", async () => {
    const fetcher = async (
      input: URL | RequestInfo,
      init?: RequestInit,
    ) => {
      expect(input.toString()).toContain(
        "https://valhalla1.openstreetmap.de/route",
      );
      expect(init?.method).toBe("POST");
      const requestBody = JSON.parse(String(init?.body)) as {
        costing: string;
        costing_options: { motorcycle: { use_tolls: number } };
      };
      expect(requestBody.costing).toBe("motorcycle");
      expect(requestBody.costing_options.motorcycle.use_tolls).toBe(0);
      return Response.json({
        trip: {
          locations: [
            { lat: -6.2374, lon: 106.7249 },
            { lat: -6.6191, lon: 106.9014 },
          ],
          legs: [{ shape: "????", maneuvers: [] }],
          summary: { length: 68.247, time: 9_789 },
        },
      });
    };

    const route = await routeByTravelMode(
      [
        { name: "Awal", lat: -6.2374, lon: 106.7249 },
        { name: "Tujuan", lat: -6.6191, lon: 106.9014 },
      ],
      "motorcycle",
      { fetcher },
    );

    expect(route.travelMode).toBe("motorcycle");
    expect(route.distanceMeters).toBeCloseTo(68_247);
  });

  it("decodes Valhalla polyline6 geometry", () => {
    expect(decodeValhallaPolyline("????")).toEqual([
      { lat: 0, lon: 0 },
      { lat: 0, lon: 0 },
    ]);
  });

  it("reads Photon geocoding responses", async () => {
    const fetcher = async (input: URL | RequestInfo) => {
      expect(input.toString()).toContain("https://photon.example.test/api/");
      return Response.json({
        type: "FeatureCollection",
        features: [
          {
            geometry: {
              type: "Point",
              coordinates: [106.827153, -6.175392],
            },
            properties: {
              name: "Monas",
              city: "Jakarta",
              country: "Indonesia",
            },
          },
        ],
      });
    };

    await expect(
      geocodeLocation("Monas", {
        fetcher,
        geocodingUrl: "https://photon.example.test",
        geocodingProvider: "photon",
      }),
    ).resolves.toEqual({
      name: "Monas, Jakarta, Indonesia",
      lat: -6.175392,
      lon: 106.827153,
    });
  });
});

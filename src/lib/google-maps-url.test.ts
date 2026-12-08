import { describe, expect, it } from "vitest";
import {
  isAllowedGoogleHost,
  parseCoordinateText,
  parseGoogleMapsUrl,
  resolveGoogleMapsUrl,
} from "@/lib/google-maps-url";

describe("Google Maps URL parsing", () => {
  it("parses universal directions links with encoded waypoints", () => {
    const parsed = parseGoogleMapsUrl(
      "https://www.google.com/maps/dir/?api=1&origin=Monas%2C+Jakarta&destination=Ancol%2C+Jakarta&travelmode=bicycling&waypoints=Kota+Tua%7CMangga+Dua",
    );

    expect(parsed.locations).toEqual([
      "Monas, Jakarta",
      "Kota Tua",
      "Mangga Dua",
      "Ancol, Jakarta",
    ]);
  });

  it("parses path-based directions and ignores map metadata", () => {
    const parsed = parseGoogleMapsUrl(
      "https://maps.google.com/maps/dir/Bundaran+HI/Jakarta+Kota/Monas/@-6.19,106.82,13z/data=!4m2!4m1!3e1",
    );

    expect(parsed.locations).toEqual([
      "Bundaran HI",
      "Jakarta Kota",
      "Monas",
    ]);
  });

  it("prefers exact coordinates embedded in Google Maps route data", () => {
    const parsed = parseGoogleMapsUrl(
      "https://www.google.com/maps/dir/Alamat+panjang/Alamat+tujuan/@-6.25,106.70,13z/data=!4m14!4m13!1m5!1m1!1splace-a!2m2!1d106.7249626!2d-6.2374234!1m5!1m1!1splace-b!2m2!1d106.9014081!2d-6.6191938!3e9",
    );

    expect(parsed.locations).toEqual([
      "-6.2374234,106.7249626",
      "-6.6191938,106.9014081",
    ]);
    expect(parsed.travelMode).toBe("motorcycle");
  });

  it("accepts coordinate route points", () => {
    const parsed = parseGoogleMapsUrl(
      "https://www.google.com/maps/dir/-6.175392,106.827153/-6.1226,106.8504",
    );

    expect(parseCoordinateText(parsed.locations[0])).toEqual({
      lat: -6.175392,
      lon: 106.827153,
    });
  });

  it("rejects unsupported hosts and plain place URLs", () => {
    expect(() =>
      parseGoogleMapsUrl("https://example.com/maps/dir/a/b"),
    ).toThrowError(/Host URL tidak didukung/);
    expect(() =>
      parseGoogleMapsUrl("https://www.google.com/maps/place/Monas"),
    ).toThrowError(/tidak mengandung titik awal dan tujuan/);
  });

  it("does not allow lookalike Google hosts", () => {
    expect(isAllowedGoogleHost("google.com.evil.test")).toBe(false);
    expect(isAllowedGoogleHost("maps.app.goo.gl")).toBe(true);
  });

  it("follows allowed Google short-link redirects", async () => {
    const fetcher = async () =>
      new Response(null, {
        status: 302,
        headers: {
          location:
            "https://www.google.com/maps/dir/Monas/Ancol?travelmode=bicycling",
        },
      });

    await expect(
      resolveGoogleMapsUrl("https://maps.app.goo.gl/example", fetcher),
    ).resolves.toContain("/maps/dir/Monas/Ancol");
  });
});

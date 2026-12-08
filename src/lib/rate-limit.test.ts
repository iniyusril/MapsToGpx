import { beforeEach, describe, expect, it } from "vitest";
import {
  consumeConversionRateLimit,
  resetRateLimitsForTests,
} from "@/lib/rate-limit";

beforeEach(() => {
  resetRateLimitsForTests();
});

describe("conversion rate limiting", () => {
  it("allows six requests and blocks the seventh", () => {
    for (let request = 0; request < 6; request += 1) {
      expect(consumeConversionRateLimit("client-a").allowed).toBe(true);
    }

    expect(consumeConversionRateLimit("client-a")).toMatchObject({
      allowed: false,
      retryAfterSeconds: expect.any(Number),
    });
  });

  it("keeps clients in separate buckets", () => {
    for (let request = 0; request < 6; request += 1) {
      consumeConversionRateLimit("client-a");
    }
    expect(consumeConversionRateLimit("client-b").allowed).toBe(true);
  });
});

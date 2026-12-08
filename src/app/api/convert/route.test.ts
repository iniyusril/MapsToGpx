import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/convert/route";
import { resetRateLimitsForTests } from "@/lib/rate-limit";

beforeEach(() => {
  resetRateLimitsForTests();
});

describe("POST /api/convert", () => {
  it("returns a useful validation error for missing URLs", async () => {
    const request = new NextRequest("http://localhost/api/convert", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });

    const response = await POST(request);

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      error: { code: "URL_REQUIRED" },
    });
    expect(response.headers.get("cache-control")).toBe("no-store, private");
  });
});

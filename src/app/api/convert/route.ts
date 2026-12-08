import { NextRequest, NextResponse } from "next/server";
import { AppError } from "@/lib/app-error";
import { convertGoogleMapsRoute } from "@/lib/convert-route";
import { consumeConversionRateLimit } from "@/lib/rate-limit";
import type { ApiErrorBody } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function clientKey(request: NextRequest): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  return (
    forwardedFor?.split(",")[0]?.trim() ||
    realIp?.trim() ||
    "unknown-client"
  );
}

function errorResponse(error: unknown): NextResponse<ApiErrorBody> {
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      {
        status: error.status,
        headers: { "Cache-Control": "no-store, private" },
      },
    );
  }

  if (error instanceof SyntaxError) {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_JSON",
          message: "Isi request bukan JSON yang valid.",
        },
      },
      { status: 400, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "Konversi gagal karena kesalahan internal.",
      },
    },
    { status: 500, headers: { "Cache-Control": "no-store, private" } },
  );
}

export async function POST(request: NextRequest) {
  const limit = consumeConversionRateLimit(clientKey(request));
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMITED",
          message: `Terlalu banyak percobaan. Coba lagi dalam ${limit.retryAfterSeconds} detik.`,
        },
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store, private",
          "Retry-After": String(limit.retryAfterSeconds),
        },
      },
    );
  }

  try {
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > 4_096) {
      throw new AppError(
        "REQUEST_TOO_LARGE",
        "Request terlalu besar. Hanya kirim satu URL Google Maps.",
        413,
      );
    }

    const rawBody = await request.text();
    if (rawBody.length > 4_096) {
      throw new AppError(
        "REQUEST_TOO_LARGE",
        "Request terlalu besar. Hanya kirim satu URL Google Maps.",
        413,
      );
    }

    const body = JSON.parse(rawBody) as unknown;
    if (
      !body ||
      typeof body !== "object" ||
      !("url" in body) ||
      typeof body.url !== "string" ||
      body.url.trim().length === 0
    ) {
      throw new AppError(
        "URL_REQUIRED",
        "Tempel URL rute Google Maps terlebih dahulu.",
        422,
      );
    }

    if (body.url.length > 3_500) {
      throw new AppError(
        "URL_TOO_LONG",
        "URL Google Maps terlalu panjang. Salin link dari menu Bagikan kembali.",
        422,
      );
    }

    if (
      process.env.NODE_ENV === "production" &&
      !process.env.OSM_SERVICE_CONTACT
    ) {
      throw new AppError(
        "SERVICE_CONTACT_MISSING",
        "Operator aplikasi belum mengatur OSM_SERVICE_CONTACT. Lihat README deployment.",
        503,
      );
    }

    const result = await convertGoogleMapsRoute(body.url);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store, private" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

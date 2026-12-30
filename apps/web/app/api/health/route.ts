import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_API_BASE =
  "https://br-morning-fire-bn6zbfen-api.compute.c-10.us-east-2.aws.neon.tech";

export async function GET() {
  const base = (process.env.API_BASE_URL || DEFAULT_API_BASE).replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/health/deep`, { cache: "no-store" });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Backend health check failed",
      },
      { status: 502 },
    );
  }
}

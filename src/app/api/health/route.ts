import { NextResponse } from "next/server";

// Hardened Health Check Endpoint for Monitoring & Uptime
// Answers 503 when Supabase cannot be reached

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const isDetailed = searchParams.get("details") === "true";
  const authHeader = req.headers.get("Authorization");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  let dbOk = false;
  let dbLatencyMs = -1;

  if (supabaseUrl) {
    const start = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);

      // Ping Supabase REST root: status 200, 401 (auth gate active) or 404 indicates upstream is alive
      const res = await fetch(`${supabaseUrl}/rest/v1/`, {
        method: "HEAD",
        headers: supabaseKey ? {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        } : {},
        signal: controller.signal,
      });

      clearTimeout(timer);
      dbLatencyMs = Date.now() - start;
      // As long as Supabase responds with HTTP status, upstream connectivity is verified
      dbOk = res.status >= 200 && res.status < 500;
    } catch {
      dbLatencyMs = Date.now() - start;
    }
  }

  // 1. Detailed View Requested (Protected)
  if (isDetailed) {
    const healthSecret = process.env.HEALTH_CHECK_SECRET;
    if (!healthSecret || !authHeader || authHeader !== `Bearer ${healthSecret}`) {
      return NextResponse.json(
        { error: "Unauthorized: Invalid or missing HEALTH_CHECK_SECRET token" },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        status: dbOk ? "healthy" : "degraded",
        timestamp: new Date().toISOString(),
        database: {
          endpoint: `${supabaseUrl}/rest/v1/`,
          connected: dbOk,
          latencyMs: dbLatencyMs,
        },
        environment: process.env.NODE_ENV || "production",
      },
      {
        status: dbOk ? 200 : 503,
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
      }
    );
  }

  // 2. Public Clean View for Uptime Monitors & Visitors
  return NextResponse.json(
    {
      status: dbOk ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      service: "PR Agent Production Gateway",
      database: dbOk ? "connected" : "unreachable"
    },
    {
      status: dbOk ? 200 : 503,
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    }
  );
}

import { NextResponse } from "next/server";

// GET /api/btl/stats
// Live BTL Runtime usage for this workspace — aggregated from the gateway's own
// /v1/requests ledger. Every Imprint AI call (extraction, contradiction check,
// rerank, "Ask your memory") flows through BTL, so this is a real-time view of
// what the runtime routed, cached, deduped, and saved. The BTL key stays
// server-side and is never exposed to the browser.

export const dynamic = "force-dynamic";

type ReqRecord = {
  timestamp?: string;
  model?: string;
  summary?: {
    requested_model?: string;
    provider_id?: string;
    provider_model_id?: string;
    status?: string;
    cache_status?: string;
    dedupe_status?: string;
    route_reason?: string;
    latency_ms?: number;
    input_tokens?: number;
    output_tokens?: number;
    cached_input_tokens?: number;
    estimated_upstream_cost?: number;
    benchmark_direct_cost?: number;
    actual_upstream_cost?: number;
    customer_charge?: number;
    customer_saved?: number;
    created_at?: string;
  };
};

export async function GET() {
  const key = process.env.BTL_API_KEY || process.env.BTL_RUNTIME_KEY;
  const base = process.env.BTL_BASE_URL || "https://api.badtheorylabs.com/v1";
  const model = process.env.BTL_MODEL || "btl-2";

  if (!key) {
    return NextResponse.json({ configured: false });
  }

  let records: ReqRecord[] = [];
  try {
    const res = await fetch(`${base}/requests?limit=200`, {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json({ configured: true, error: `BTL /requests → HTTP ${res.status}`, model }, { status: 200 });
    }
    const json = await res.json();
    records = Array.isArray(json?.data) ? json.data : [];
  } catch (e) {
    return NextResponse.json({ configured: true, error: (e as Error).message, model }, { status: 200 });
  }

  const n = records.length;
  const agg = {
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens: 0,
    cacheHits: 0,
    dedupeHits: 0,
    errors: 0,
    upstreamCost: 0,     // what the underlying provider would charge (benchmark direct)
    charged: 0,          // what BTL billed
    saved: 0,            // BTL-reported customer savings
    latencySum: 0,
    latencyCount: 0,
    // Cache economics: on an exact-response-cache hit BTL serves without calling
    // the provider (upstream cost 0), so the benchmark direct cost is money the
    // provider would have charged but didn't — real, attributable savings.
    costAvoidedByCache: 0,
    hitLatencySum: 0,
    hitLatencyCount: 0,
    missLatencySum: 0,
    missLatencyCount: 0,
  };
  const byModel: Record<string, number> = {};       // requested slug (e.g. btl-2)
  const byProvider: Record<string, number> = {};    // where BTL routed it (openai/anthropic/…)
  const byRoute: Record<string, number> = {};       // btl-2 → gpt-4o-mini style routing

  for (const r of records) {
    const s = r.summary || {};
    agg.inputTokens += s.input_tokens || 0;
    agg.outputTokens += s.output_tokens || 0;
    agg.cachedInputTokens += s.cached_input_tokens || 0;
    const isHit = (s.cache_status || "").toLowerCase() === "hit";
    if (isHit) agg.cacheHits++;
    if ((s.dedupe_status || "none").toLowerCase() !== "none") agg.dedupeHits++;
    if ((s.status || "success").toLowerCase() !== "success") agg.errors++;
    const benchCost = s.benchmark_direct_cost || s.actual_upstream_cost || 0;
    agg.upstreamCost += benchCost;
    agg.charged += s.customer_charge || 0;
    agg.saved += s.customer_saved || 0;
    if (isHit) agg.costAvoidedByCache += benchCost;   // provider call skipped
    if (typeof s.latency_ms === "number") {
      agg.latencySum += s.latency_ms; agg.latencyCount++;
      if (isHit) { agg.hitLatencySum += s.latency_ms; agg.hitLatencyCount++; }
      else { agg.missLatencySum += s.latency_ms; agg.missLatencyCount++; }
    }

    const slug = s.requested_model || r.model || "unknown";
    byModel[slug] = (byModel[slug] || 0) + 1;
    const prov = s.provider_id || "unknown";
    byProvider[prov] = (byProvider[prov] || 0) + 1;
    if (s.requested_model && s.provider_model_id) {
      const routeKey = `${s.requested_model} → ${s.provider_model_id}`;
      byRoute[routeKey] = (byRoute[routeKey] || 0) + 1;
    }
  }

  const recent = records.slice(0, 12).map((r) => {
    const s = r.summary || {};
    return {
      time: s.created_at || r.timestamp || "",
      requestedModel: s.requested_model || r.model || "—",
      routedTo: s.provider_model_id || "—",
      provider: s.provider_id || "—",
      cache: s.cache_status || "—",
      dedupe: s.dedupe_status || "none",
      latencyMs: s.latency_ms ?? null,
      inputTokens: s.input_tokens ?? 0,
      outputTokens: s.output_tokens ?? 0,
      charge: s.customer_charge ?? 0,
      status: s.status || "success",
    };
  });

  const totalTokens = agg.inputTokens + agg.outputTokens;
  const cacheHitRate = n ? agg.cacheHits / n : 0;
  // Tokens BTL served from cache instead of re-sending to a provider.
  const tokensAvoidedByCache = agg.cachedInputTokens;
  const avgLatencyMs = agg.latencyCount ? Math.round(agg.latencySum / agg.latencyCount) : 0;
  const avgHitLatencyMs = agg.hitLatencyCount ? Math.round(agg.hitLatencySum / agg.hitLatencyCount) : 0;
  const avgMissLatencyMs = agg.missLatencyCount ? Math.round(agg.missLatencySum / agg.missLatencyCount) : 0;
  // How much faster a cache hit is served vs a live provider call (real round-trips).
  const latencyReductionPct = avgMissLatencyMs && avgHitLatencyMs
    ? Math.max(0, 1 - avgHitLatencyMs / avgMissLatencyMs) : 0;

  return NextResponse.json({
    configured: true,
    model,
    totals: {
      requests: n,
      inputTokens: agg.inputTokens,
      outputTokens: agg.outputTokens,
      totalTokens,
      cachedInputTokens: agg.cachedInputTokens,
      tokensAvoidedByCache,
      cacheHits: agg.cacheHits,
      cacheHitRate,
      dedupeHits: agg.dedupeHits,
      errors: agg.errors,
      upstreamCost: agg.upstreamCost,
      charged: agg.charged,
      saved: agg.saved,
      costAvoidedByCache: agg.costAvoidedByCache,
      avgLatencyMs,
      avgHitLatencyMs,
      avgMissLatencyMs,
      latencyReductionPct,
    },
    byModel: Object.entries(byModel).sort((a, b) => b[1] - a[1]),
    byProvider: Object.entries(byProvider).sort((a, b) => b[1] - a[1]),
    byRoute: Object.entries(byRoute).sort((a, b) => b[1] - a[1]),
    recent,
  });
}

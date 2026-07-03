"use client";

import { useEffect, useState, useCallback } from "react";

// Live "best use of runtime" panel — reads the BTL gateway's own usage ledger
// (via /api/btl/stats) and shows what the runtime routed, cached, deduped, and
// cost for every AI operation Imprint sent through it.

type Stats = {
  configured: boolean;
  model?: string;
  error?: string;
  totals?: {
    requests: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    cachedInputTokens: number;
    tokensAvoidedByCache: number;
    cacheHits: number;
    cacheHitRate: number;
    dedupeHits: number;
    errors: number;
    upstreamCost: number;
    charged: number;
    saved: number;
    costAvoidedByCache: number;
    avgLatencyMs: number;
    avgHitLatencyMs: number;
    avgMissLatencyMs: number;
    latencyReductionPct: number;
  };
  byModel?: [string, number][];
  byProvider?: [string, number][];
  byRoute?: [string, number][];
  recent?: {
    time: string; requestedModel: string; routedTo: string; provider: string;
    cache: string; dedupe: string; latencyMs: number | null;
    inputTokens: number; outputTokens: number; charge: number; status: string;
  }[];
};

const CARD = { background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 12 } as const;
const LABEL = { fontSize: 11, color: "rgba(255,255,255,0.3)", margin: "0 0 6px", textTransform: "uppercase" as const, letterSpacing: "0.07em" };
const SECTION_LABEL = { fontSize: 12, fontWeight: 600, color: "rgba(255,255,255,0.4)", textTransform: "uppercase" as const, letterSpacing: "0.07em", margin: "0 0 16px" };

const fmtInt = (n: number) => n.toLocaleString("en-US");
const fmtUSD = (n: number) => {
  if (!n) return "$0";
  if (n < 0.01) return `$${n.toFixed(6)}`;
  if (n < 1) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
};
const fmtPct = (r: number) => `${Math.round(r * 100)}%`;

function StatCard({ label, value, accent, sub }: { label: string; value: string | number; accent: string; sub?: string }) {
  return (
    <div style={{ ...CARD, padding: "16px 18px" }}>
      <p style={LABEL}>{label}</p>
      <p style={{ fontSize: 26, fontWeight: 600, color: accent, margin: 0, lineHeight: 1.05 }}>{value}</p>
      {sub && <p style={{ fontSize: 11, color: "rgba(255,255,255,0.2)", margin: "5px 0 0" }}>{sub}</p>}
    </div>
  );
}

function BreakdownBars({ title, rows, accent }: { title: string; rows: [string, number][]; accent: string }) {
  const max = Math.max(...rows.map(([, c]) => c), 1);
  return (
    <div style={{ ...CARD, padding: "18px 20px" }}>
      <p style={SECTION_LABEL}>{title}</p>
      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: "rgba(255,255,255,0.2)" }}>No data yet.</p>
      ) : rows.map(([name, count]) => (
        <div key={name} style={{ marginBottom: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
            <span style={{ fontSize: 12, color: "rgba(255,255,255,0.6)", fontFamily: "var(--font-mono, monospace)" }}>{name}</span>
            <span style={{ fontSize: 12, color: "rgba(255,255,255,0.3)" }}>{count}</span>
          </div>
          <div style={{ height: 6, background: "rgba(255,255,255,0.05)", borderRadius: 3 }}>
            <div style={{ height: "100%", width: `${(count / max) * 100}%`, background: accent, borderRadius: 3, transition: "width 0.6s ease" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function BtlRuntimePanel() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/btl/stats", { cache: "no-store" });
      setStats(await res.json());
    } catch {
      setStats({ configured: false });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const t = stats?.totals;

  return (
    <div style={{ animation: "fade-in 0.3s ease both", maxWidth: 820, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h1 style={{ fontSize: 24, fontWeight: 700, color: "rgba(255,255,255,0.92)", letterSpacing: "-0.02em", margin: 0 }}>BTL Runtime</h1>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, color: "#4ade80", background: "rgba(74,222,128,0.1)", border: "1px solid rgba(74,222,128,0.25)", borderRadius: 999, padding: "3px 9px" }}>
              <span style={{ width: 6, height: 6, borderRadius: 999, background: "#4ade80", boxShadow: "0 0 8px #4ade80" }} /> live
            </span>
          </div>
          <p style={{ fontSize: 13.5, color: "rgba(255,255,255,0.32)", margin: "5px 0 0" }}>
            Every Imprint AI call — extraction, contradiction checks, reranking, Ask — routed through the{" "}
            <span style={{ color: "rgba(255,255,255,0.55)" }}>BTL Runtime</span> gateway
            {stats?.model && <> on <span style={{ fontFamily: "monospace", color: "#a78bfa" }}>{stats.model}</span></>}.
          </p>
        </div>
        <button onClick={load} disabled={loading}
          style={{ padding: "8px 14px", borderRadius: 9, border: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.03)", color: "rgba(255,255,255,0.5)", fontSize: 12.5, cursor: loading ? "default" : "pointer", opacity: loading ? 0.5 : 1 }}>
          {loading ? "Refreshing…" : "↻ Refresh"}
        </button>
      </div>

      {/* States */}
      {!stats ? null : stats.configured === false ? (
        <div style={{ ...CARD, padding: "40px 24px", textAlign: "center" }}>
          <p style={{ fontSize: 15, color: "rgba(255,255,255,0.6)", margin: "0 0 6px" }}>BTL Runtime isn&apos;t configured</p>
          <p style={{ fontSize: 13, color: "rgba(255,255,255,0.3)", margin: 0 }}>
            Set <code style={{ color: "#a78bfa" }}>BTL_API_KEY</code> in your environment to route AI calls through the gateway and light up this panel.
          </p>
        </div>
      ) : stats.error ? (
        <div style={{ ...CARD, padding: "24px", borderColor: "rgba(239,68,68,0.25)" }}>
          <p style={{ fontSize: 13.5, color: "#f87171", margin: 0 }}>Couldn&apos;t reach the BTL usage ledger: {stats.error}</p>
        </div>
      ) : t && t.requests === 0 ? (
        <div style={{ ...CARD, padding: "40px 24px", textAlign: "center" }}>
          <p style={{ fontSize: 15, color: "rgba(255,255,255,0.6)", margin: "0 0 6px" }}>No runtime activity yet</p>
          <p style={{ fontSize: 13, color: "rgba(255,255,255,0.3)", margin: 0 }}>Save a memory or ask a question — calls will appear here in real time.</p>
        </div>
      ) : t ? (
        <>
          {/* Primary stats */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 12 }}>
            <StatCard label="Requests routed" value={fmtInt(t.requests)} accent="#4eecd8" sub="through BTL gateway" />
            <StatCard label="Tokens processed" value={fmtInt(t.totalTokens)} accent="#a78bfa" sub={`${fmtInt(t.inputTokens)} in · ${fmtInt(t.outputTokens)} out`} />
            <StatCard label="Cache hit rate" value={fmtPct(t.cacheHitRate)} accent="#10a37f" sub={`${fmtInt(t.cacheHits)} of ${fmtInt(t.requests)} served from cache`} />
            <StatCard label="Latency saved by cache" value={t.latencyReductionPct ? fmtPct(t.latencyReductionPct) : "—"} accent="#cf8f6d" sub={t.avgHitLatencyMs ? `${fmtInt(t.avgHitLatencyMs)}ms cached vs ${fmtInt(t.avgMissLatencyMs)}ms live` : `avg ${fmtInt(t.avgLatencyMs)}ms round-trip`} />
          </div>

          {/* Cost / savings */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 20 }}>
            <StatCard label="Upstream cost" value={fmtUSD(t.upstreamCost)} accent="rgba(255,255,255,0.85)" sub="direct provider price" />
            <StatCard label="Billed by BTL" value={fmtUSD(t.charged)} accent="rgba(255,255,255,0.85)" sub="metered on the gateway" />
            <StatCard label="Provider cost avoided" value={fmtUSD(t.costAvoidedByCache)} accent="#4ade80" sub={`${fmtInt(t.cacheHits)} cache hits · ${fmtInt(t.dedupeHits)} deduped`} />
          </div>

          {/* Routing + providers */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
            <BreakdownBars title="Smart routing — slug → model" rows={stats.byRoute || []} accent="#7c3aed" />
            <BreakdownBars title="Providers BTL routed to" rows={stats.byProvider || []} accent="#0070f3" />
          </div>

          {/* Recent requests */}
          <div style={{ ...CARD, padding: "18px 20px" }}>
            <p style={SECTION_LABEL}>Recent requests</p>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <thead>
                  <tr style={{ color: "rgba(255,255,255,0.3)", textAlign: "left" }}>
                    {["Model", "Routed to", "Cache", "Latency", "Tokens", "Cost"].map((h, i) => (
                      <th key={h} style={{ padding: "6px 8px", fontWeight: 500, textAlign: i >= 3 ? "right" : "left", whiteSpace: "nowrap" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(stats.recent || []).map((r, i) => (
                    <tr key={i} style={{ borderTop: "1px solid rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.65)" }}>
                      <td style={{ padding: "7px 8px", fontFamily: "monospace", color: "#a78bfa", whiteSpace: "nowrap" }}>{r.requestedModel}</td>
                      <td style={{ padding: "7px 8px", fontFamily: "monospace", whiteSpace: "nowrap" }}>{r.routedTo}</td>
                      <td style={{ padding: "7px 8px" }}>
                        <span style={{ fontSize: 11, padding: "2px 7px", borderRadius: 999, background: r.cache === "hit" ? "rgba(16,163,127,0.15)" : "rgba(255,255,255,0.05)", color: r.cache === "hit" ? "#34d399" : "rgba(255,255,255,0.4)" }}>{r.cache}</span>
                      </td>
                      <td style={{ padding: "7px 8px", textAlign: "right", whiteSpace: "nowrap" }}>{r.latencyMs != null ? `${r.latencyMs}ms` : "—"}</td>
                      <td style={{ padding: "7px 8px", textAlign: "right", whiteSpace: "nowrap" }}>{fmtInt(r.inputTokens + r.outputTokens)}</td>
                      <td style={{ padding: "7px 8px", textAlign: "right", whiteSpace: "nowrap", color: "rgba(255,255,255,0.45)" }}>{fmtUSD(r.charge)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <p style={{ fontSize: 11, color: "rgba(255,255,255,0.22)", margin: "14px 2px 0", textAlign: "center" }}>
            Live from the BTL Runtime usage ledger · last {fmtInt((stats.recent || []).length ? t.requests : 0)} requests · key stays server-side
          </p>
        </>
      ) : (
        <div style={{ ...CARD, padding: "40px", textAlign: "center", color: "rgba(255,255,255,0.3)", fontSize: 13 }}>Loading runtime stats…</div>
      )}
    </div>
  );
}

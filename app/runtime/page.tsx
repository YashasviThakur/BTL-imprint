import BtlRuntimePanel from "@/app/components/BtlRuntimePanel";
import Link from "next/link";

export const metadata = {
  title: "BTL Runtime — Imprint",
  description: "Live view of every Imprint AI call routed through the BTL Runtime gateway.",
};

export default function RuntimePage() {
  return (
    <main style={{ minHeight: "100vh", background: "#000000", padding: "48px 24px 80px" }}>
      <div style={{ maxWidth: 820, margin: "0 auto 20px" }}>
        <Link href="/dashboard" style={{ fontSize: 12.5, color: "rgba(255,255,255,0.35)", textDecoration: "none" }}>
          ← Back to dashboard
        </Link>
      </div>
      <BtlRuntimePanel />
    </main>
  );
}

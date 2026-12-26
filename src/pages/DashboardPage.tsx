import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { Link } from "react-router-dom";
import type { Guest, Scan } from "../types";

export default function DashboardPage() {
  const [guests, setGuests] = useState<Guest[]>([]);
  const [scans, setScans] = useState<Scan[]>([]);
  const [loading, setLoading] = useState(true);

  async function fetchAll() {
    const [gRes, sRes] = await Promise.all([
      supabase.from("guests").select("*"),
      supabase.from("scans").select("guest_id, status").eq("status", "valid"),
    ]);
    if (gRes.data) setGuests(gRes.data as Guest[]);
    if (sRes.data) setScans(sRes.data as Scan[]);
    setLoading(false);
  }

  useEffect(() => {
    fetchAll();

    const channel = supabase
      .channel("dashboard-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "guests" }, fetchAll)
      .on("postgres_changes", { event: "*", schema: "public", table: "scans" }, fetchAll)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const checkedIds = new Set(scans.map((s) => s.guest_id));
  const presentes = guests.filter((g) => checkedIds.has(g.id));
  const walkinsPresentes = presentes.filter((g) => g.is_walkin).length;

  const sum = (arr: Guest[], key: "adult_count" | "child_count" | "party_size") =>
    arr.reduce((acc, g) => acc + (g[key] ?? 0), 0);

  const stats = {
    adultosPrev: sum(guests, "adult_count"),
    adultosPres: sum(presentes, "adult_count"),
    criancasPrev: sum(guests, "child_count"),
    criancasPres: sum(presentes, "child_count"),
    totalPrev: sum(guests, "party_size"),
    totalPres: sum(presentes, "party_size"),
    gruposPrev: guests.length,
    gruposPres: presentes.length,
    walkinsPres: walkinsPresentes,
  };

  if (loading) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: "#666" }}>
        Carregando…
      </div>
    );
  }

  return (
    <div style={{ padding: 24, fontFamily: "system-ui, sans-serif", background: "#fafafa", minHeight: "100vh" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 24 }}>Dashboard da Festa</h1>
        <div style={{ display: "flex", gap: 12 }}>
          <Link to="/admin" style={{ color: "#2563eb", textDecoration: "none", fontSize: 14 }}>
            ← Voltar ao Admin
          </Link>
          <Link to="/scan" style={{ color: "#2563eb", textDecoration: "none", fontSize: 14 }}>
            Ir para Portaria
          </Link>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
        <Card title="Adultos" previsto={stats.adultosPrev} presente={stats.adultosPres} />
        <Card title="Crianças" previsto={stats.criancasPrev} presente={stats.criancasPres} />
        <Card title="Total de pessoas" previsto={stats.totalPrev} presente={stats.totalPres} />
        <Card title="Grupos / Convites" previsto={stats.gruposPrev} presente={stats.gruposPres} />
      </div>

      <div style={{ marginTop: 16, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
        <div style={{ background: "#fff", padding: 20, borderRadius: 12, border: "1px solid #e5e7eb" }}>
          <div style={{ fontSize: 13, color: "#666", marginBottom: 8 }}>Fora da lista (já chegaram)</div>
          <div style={{ fontSize: 32, fontWeight: 700, color: "#d97706" }}>{stats.walkinsPres}</div>
        </div>
        <div style={{ background: "#fff", padding: 20, borderRadius: 12, border: "1px solid #e5e7eb" }}>
          <div style={{ fontSize: 13, color: "#666", marginBottom: 8 }}>Ainda não chegaram (grupos)</div>
          <div style={{ fontSize: 32, fontWeight: 700, color: "#6b7280" }}>
            {stats.gruposPrev - stats.gruposPres}
          </div>
        </div>
      </div>
    </div>
  );
}

function Card({ title, previsto, presente }: { title: string; previsto: number; presente: number }) {
  const pct = previsto > 0 ? Math.round((presente / previsto) * 100) : 0;
  return (
    <div style={{ background: "#fff", padding: 20, borderRadius: 12, border: "1px solid #e5e7eb" }}>
      <div style={{ fontSize: 13, color: "#666", marginBottom: 8 }}>{title}</div>
      <div style={{ fontSize: 28, fontWeight: 700 }}>
        {presente}
        <span style={{ fontSize: 16, color: "#999", fontWeight: 400 }}> / {previsto}</span>
      </div>
      <div style={{ fontSize: 12, color: "#999", marginTop: 6 }}>
        presente / previsto · {pct}%
      </div>
    </div>
  );
}
import { useEffect, useState } from "react";
import LoginPage from "./components/LoginPage";
import MenuManagement from "./components/MenuManagement";
import OrderBoard from "./components/OrderBoard";
import SalesReport from "./components/SalesReport";
import TableBoard from "./components/TableBoard";
import type { FeatureFlags } from "./components/OrderForm";
import "./index.css";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface AuthUser {
  id: string;
  name: string;
  email: string;
  roles: string[];
}

interface ActiveConfig {
  product: string;
  productCode: string;
  features: FeatureFlags & Record<string, unknown>;
  outlet: { name: string; address: string };
}

type LoadState =
  | { kind: "loading" }
  | { kind: "authenticated"; user: AuthUser }
  | { kind: "unauthenticated" };

type Tab = "orders" | "tables" | "menu" | "report";

const FALLBACK_FEATURES: FeatureFlags = {
  channels: ["TAKEAWAY"],
  tableManagement: false,
  paymentTiming: "PAY_FIRST",
};

export default function App() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [token, setToken] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("orders");
  const [config, setConfig] = useState<ActiveConfig | null>(null);

  useEffect(() => {
    const savedToken = localStorage.getItem("warungku_token");
    if (!savedToken) {
      setState({ kind: "unauthenticated" });
      return;
    }

    setToken(savedToken);
    fetch(`${API_BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${savedToken}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Token tidak valid");
        return res.json();
      })
      .then((data) => {
        setState({ kind: "authenticated", user: data.user });
        if (data.user.roles.includes("KITCHEN") && !data.user.roles.includes("CASHIER") && !data.user.roles.includes("OWNER")) {
          setTab("menu");
        }
      })
      .catch(() => {
        localStorage.removeItem("warungku_token");
        setToken(null);
        setState({ kind: "unauthenticated" });
      });
  }, []);

  useEffect(() => {
    if (state.kind !== "authenticated" || !token) return;
    fetch(`${API_BASE}/api/config`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ActiveConfig | null) => setConfig(data))
      .catch(() => setConfig(null));
  }, [state.kind, token]);

  const handleLogin = async (creds: { email: string; password: string }) => {
    try {
      const response = await fetch(`${API_BASE}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(creds),
      });
      const data = await response.json();
      if (response.ok && data.token) {
        localStorage.setItem("warungku_token", data.token);
        setToken(data.token);
        setState({ kind: "authenticated", user: data.user });
        setTab(
          data.user.roles.includes("CASHIER") || data.user.roles.includes("OWNER")
            ? "orders"
            : "menu"
        );
      } else {
        throw new Error(data.message || "Login gagal");
      }
    } catch (error) {
      throw error instanceof Error ? error : new Error("Terjadi kesalahan jaringan");
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("warungku_token");
    setToken(null);
    setConfig(null);
    setState({ kind: "unauthenticated" });
  };

  if (state.kind === "unauthenticated") {
    return <LoginPage handleLogin={handleLogin} />;
  }

  if (state.kind === "loading" || !token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">Memuat...</p>
      </div>
    );
  }

  const canUseOrdersBoard =
    state.user.roles.includes("CASHIER") || state.user.roles.includes("OWNER");
  const isOwner = state.user.roles.includes("OWNER");
  const features: FeatureFlags = config?.features ?? FALLBACK_FEATURES;
  const canUseTables = canUseOrdersBoard && features.tableManagement;

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col px-6 py-12">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-brand-600">
            Software Product Line
            {config ? ` · ${config.product}` : ""}
          </p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">
            {config?.outlet.name ?? "WarungKu"}
          </h1>
          <p className="mt-1 text-slate-500">
            Masuk sebagai {state.user.name} ({state.user.roles.join(", ")})
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canUseOrdersBoard && (
            <button
              type="button"
              onClick={() => setTab("orders")}
              className={`rounded-lg px-4 py-2 text-sm ${
                tab === "orders"
                  ? "bg-brand-600 text-white"
                  : "border border-slate-300 text-slate-700 hover:bg-slate-50"
              }`}
            >
              Papan Pesanan
            </button>
          )}
          {canUseTables && (
            <button
              type="button"
              onClick={() => setTab("tables")}
              className={`rounded-lg px-4 py-2 text-sm ${
                tab === "tables"
                  ? "bg-brand-600 text-white"
                  : "border border-slate-300 text-slate-700 hover:bg-slate-50"
              }`}
            >
              Denah Meja
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab("menu")}
            className={`rounded-lg px-4 py-2 text-sm ${
              tab === "menu"
                ? "bg-brand-600 text-white"
                : "border border-slate-300 text-slate-700 hover:bg-slate-50"
            }`}
          >
            Menu
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => setTab("report")}
              className={`rounded-lg px-4 py-2 text-sm ${
                tab === "report"
                  ? "bg-brand-600 text-white"
                  : "border border-slate-300 text-slate-700 hover:bg-slate-50"
              }`}
            >
              Laporan
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Keluar
          </button>
        </div>
      </header>

      {tab === "orders" && canUseOrdersBoard ? (
        <OrderBoard token={token} roles={state.user.roles} features={features} />
      ) : tab === "tables" && canUseTables ? (
        <TableBoard token={token} roles={state.user.roles} />
      ) : tab === "report" && isOwner ? (
        <SalesReport token={token} />
      ) : (
        <MenuManagement token={token} roles={state.user.roles} />
      )}

      <footer className="mt-8 text-xs text-slate-400">
        Iterasi 5 — Kanal Makan di Tempat, Manajemen Meja, Pesan Antar &amp; Bayar di Akhir
      </footer>
    </main>
  );
}

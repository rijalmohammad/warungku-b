import { useEffect, useState } from "react";
import LoginPage from "./components/LoginPage";
import MenuManagement from "./components/MenuManagement";
import OrderBoard from "./components/OrderBoard";
import SalesReport from "./components/SalesReport";
import "./index.css";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface AuthUser {
  id: string;
  name: string;
  email: string;
  roles: string[];
}

type LoadState =
  | { kind: "loading" }
  | { kind: "authenticated"; user: AuthUser }
  | { kind: "unauthenticated" };

type Tab = "orders" | "menu" | "report";

export default function App() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [token, setToken] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("orders");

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

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col px-6 py-12">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-brand-600">
            Software Product Line
          </p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">WarungKu</h1>
          <p className="mt-1 text-slate-500">
            Masuk sebagai {state.user.name} ({state.user.roles.join(", ")})
          </p>
        </div>
        <div className="flex items-center gap-2">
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
        <OrderBoard token={token} roles={state.user.roles} />
      ) : tab === "report" && isOwner ? (
        <SalesReport token={token} />
      ) : (
        <MenuManagement token={token} roles={state.user.roles} />
      )}

      <footer className="mt-8 text-xs text-slate-400">
        Iterasi 4 — Pembayaran Tunai, Laporan Harian &amp; Rilis P1 (Milestone 1)
      </footer>
    </main>
  );
}

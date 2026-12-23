import { useState, useEffect } from "react";
import LoginPage from "./components/LoginPage";
import "./index.css";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface HealthResponse {
  status: string;
  product: string;
  productName: string;
  uptimeSeconds: number;
  timestamp: string;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "authenticated"; data: HealthResponse }
  | { kind: "unauthenticated" };

const defaultHealth = (): HealthResponse => ({
  status: "ok",
  product: "P1",
  productName: "Warung Basic",
  uptimeSeconds: 0,
  timestamp: new Date().toISOString(),
});

export default function App() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    const savedToken = localStorage.getItem("warungku_token");
    if (savedToken) {
      setToken(savedToken);
      setState({ kind: "authenticated", data: defaultHealth() });
    } else {
      setState({ kind: "unauthenticated" });
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    fetch(`${API_BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Token tidak valid");
        return res.json();
      })
      .then(() => {
        setState({ kind: "authenticated", data: defaultHealth() });
      })
      .catch(() => {
        localStorage.removeItem("warungku_token");
        setToken(null);
        setState({ kind: "unauthenticated" });
      });
  }, [token]);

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
        setState({ kind: "authenticated", data: defaultHealth() });
      } else {
        throw new Error(data.message || "Login gagal");
      }
    } catch (error) {
      throw error instanceof Error ? error : new Error("Terjadi kesalahan jaringan");
    }
  };

  useEffect(() => {
    if (state.kind !== "authenticated") return;
    const timer = setTimeout(() => {
      fetch(`${API_BASE}/api/health`)
        .then((res) => res.json())
        .then(() => {
          setState({
            kind: "authenticated",
            data: {
              ...state.data,
              uptimeSeconds: Math.round(
                Date.now() / 1000 - new Date(state.data.timestamp).getTime() / 1000
              ),
              timestamp: new Date().toISOString(),
            },
          });
        })
        .catch(() => undefined);
    }, 1000);
    return () => clearTimeout(timer);
  }, [state.kind]);

  if (state.kind === "unauthenticated" || state.kind === "loading") {
    return <LoginPage handleLogin={handleLogin} />;
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-12">
      <header className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-widest text-brand-600">
          Software Product Line
        </p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900">WarungKu</h1>
        <p className="mt-1 text-slate-500">
          Sistem pemesanan &amp; pembayaran restoran untuk warung, kafe, dan cloud kitchen.
        </p>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Status Aplikasi</h2>

        <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-lg bg-emerald-50 p-3">
            <dt className="font-medium text-emerald-700">Status API</dt>
            <dd className="text-emerald-900">{state.data.status}</dd>
          </div>
          <div className="rounded-lg bg-brand-50 p-3">
            <dt className="font-medium text-brand-700">Produk Aktif</dt>
            <dd className="text-brand-700">
              {state.data.product} — {state.data.productName}
            </dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <dt className="font-medium text-slate-600">Uptime</dt>
            <dd className="text-slate-800">{state.data.uptimeSeconds} detik</dd>
          </div>
        </dl>
      </section>

      <footer className="mt-8 text-xs text-slate-400">
        Iterasi 2 — Auth & Menu (Milestone 1)
      </footer>
    </main>
  );
}

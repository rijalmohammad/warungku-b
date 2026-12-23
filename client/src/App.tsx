import { useEffect, useState } from "react";

interface HealthResponse {
  status: string;
  product: string;
  productName: string;
  uptimeSeconds: number;
  timestamp: string;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; data: HealthResponse }
  | { kind: "error"; message: string };

// Mendukung URL backend kustom (Railway/Cloud) via environment variable Vercel,
// atau fallback ke relative path (memakai Vite proxy di mode dev lokal).
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";

export default function App() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;

    fetch(`${API_BASE_URL}/api/health`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as HealthResponse;
      })
      .then((data) => {
        if (!cancelled) setState({ kind: "ready", data });
      })
      .catch((error: Error) => {
        if (!cancelled) setState({ kind: "error", message: error.message });
      });

    return () => {
      cancelled = true;
    };
  }, []);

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

        {state.kind === "loading" && (
          <p className="mt-3 text-slate-500">Menghubungkan ke API…</p>
        )}

        {state.kind === "error" && (
          <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            API belum dapat dihubungi: {state.message}
          </p>
        )}

        {state.kind === "ready" && (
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
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="font-medium text-slate-600">Waktu Server</dt>
              <dd className="text-slate-800">
                {new Date(state.data.timestamp).toLocaleString("id-ID")}
              </dd>
            </div>
          </dl>
        )}
      </section>

      <footer className="mt-8 text-xs text-slate-400">
        Iterasi 1 — Fondasi, Domain Model, &amp; Config Engine (Cloud Ready)
      </footer>
    </main>
  );
}

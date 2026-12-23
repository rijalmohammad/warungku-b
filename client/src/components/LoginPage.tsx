import React, { useState, useEffect } from "react";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface LoginFormValues {
  email: string;
  password: string;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; token: string }
  | { kind: "error"; message: string };

export default function LoginPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });

  useEffect(() => {
    // Cek apakah sudah punya token di localStorage (auto-login)
    const savedToken = localStorage.getItem("warungku_token");
    if (savedToken) {
      setState({ kind: "ready", token: savedToken });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (state.kind === "loading") {
      // Cek ke API health dulu sebelum login
      fetch(`${API_BASE}/api/health`)
        .then(async (response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json();
        })
        .then((data) => {
          if (!cancelled) setState({ kind: "ready", token: "" });
        })
        .catch(() => {
          if (!cancelled) setState({ kind: "error", message: "Tidak bisa terhubung ke API" });
        });
    } else if (state.kind === "error") {
      // Coba login lagi setelah error
      const login = async () => {
        try {
          const res = await fetch(`${API_BASE}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "owner@test.com", password: "password123" }),
          });
          const data = await res.json();
          if (res.ok && data.token) {
            localStorage.setItem("warungku_token", data.token);
            setState({ kind: "ready", token: data.token });
          } else {
            setState({ kind: "error", message: data.message || "Login gagal" });
          }
        } catch (e) {
          setState({ kind: "error", message: "Terjadi kesalahan jaringan" });
        }
      };
      login();
    }

    return () => {
      cancelled = true;
    };
  }, [state.kind]);

  if (state.kind === "loading") {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center p-6">
        <p className="text-sm text-slate-500">Sistem Sedang Berjalan...</p>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="bg-red-500 text-white p-6 rounded-lg max-w-md mx-auto">
        <h3 className="mb-2">Login Gagal</h3>
        <p>{state.message}</p>
        <button
          onClick={() => setState({ kind: "loading" })}
          className="mt-4 btn bg-brand-600 text-white py-2 rounded"
        >
          Coba Lagi
        </button>
      </div>
    );
  }

  if (state.kind === "ready") {
    // Simpan token dan redirect ke halaman utama
    localStorage.setItem("warungku_token", state.token);
    // Redirect - but in a real app, use react-router
    // For now, just show success and note to manually refresh or navigate
    return (
      <div className="min-h-screen bg-gradient-to-br from-brand-500 to-emerald-500 text-white flex items-center justify-center p-6">
        <h2 className="text-3xl font-bold">Berhasil Login!</h2>
        <p className="mt-4">Token disimpan di localStorage.</p>
        <p className="mt-4">Silakan refresh halaman atau navigasi ke aplikasi utama.</p>
      </div>
    );
  }

  return null;
}

import { useEffect, useState } from "react";
import LoginPage from "./components/LoginPage";
import MenuManagement from "./components/MenuManagement";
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

export default function App() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [token, setToken] = useState<string | null>(null);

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

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col px-6 py-12">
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
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
        >
          Keluar
        </button>
      </header>

      <MenuManagement token={token} roles={state.user.roles} />

      <footer className="mt-8 text-xs text-slate-400">
        Iterasi 2 — Auth &amp; Menu (Milestone 1)
      </footer>
    </main>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import QRCode from "qrcode";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface TableItem {
  id: number;
  number: number;
  seats: number;
  qrToken: string;
  status: "Terisi" | "Kosong";
  activeOrders: Array<{ id: number; code: string; status: string }>;
}

interface TableBoardProps {
  token: string;
  roles: string[];
  qrSelfOrder?: boolean;
}

function publicOrderUrl(qrToken: string): string {
  return `${window.location.origin}/?table=${encodeURIComponent(qrToken)}`;
}

function QrImage({ value }: { value: string }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, { width: 150, margin: 1 })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [value]);

  if (!dataUrl) {
    return (
      <div className="flex h-[150px] w-[150px] items-center justify-center rounded-lg border border-dashed border-slate-300 text-[10px] text-slate-400">
        Membuat QR...
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={`QR meja ${value}`}
      className="h-[150px] w-[150px] rounded-lg border border-slate-200 bg-white p-1"
    />
  );
}

export default function TableBoard({ token, roles, qrSelfOrder = false }: TableBoardProps) {
  const canCreate = roles.includes("OWNER");
  const [tables, setTables] = useState<TableItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [number, setNumber] = useState("");
  const [seats, setSeats] = useState("4");
  const [saving, setSaving] = useState(false);

  const loadTables = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/tables`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Gagal memuat daftar meja.");
      setTables(await res.json());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat daftar meja.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTables();
    const timer = setInterval(() => void loadTables(), 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedNumber = Number(number);
    const parsedSeats = Number(seats);
    if (!Number.isInteger(parsedNumber) || parsedNumber <= 0) {
      setError("Nomor meja harus bilangan bulat positif.");
      return;
    }
    if (!Number.isInteger(parsedSeats) || parsedSeats <= 0) {
      setError("Jumlah kursi harus bilangan bulat positif.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/tables`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ number: parsedNumber, seats: parsedSeats }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Gagal menambah meja.");
      setNumber("");
      await loadTables();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menambah meja.");
    } finally {
      setSaving(false);
    }
  };

  const occupiedCount = tables.filter((table) => table.status === "Terisi").length;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Denah Meja &amp; QR Meja</h2>
          <p className="text-sm text-slate-500">
            {tables.length} meja · {occupiedCount} terisi · {tables.length - occupiedCount} kosong
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadTables()}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
        >
          Muat Ulang
        </button>
      </div>

      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {canCreate && (
        <form
          onSubmit={handleCreate}
          className="flex flex-wrap items-end gap-3 rounded-2xl border border-brand-200 bg-brand-50/40 p-4"
        >
          <label className="text-sm font-medium text-slate-700">
            Nomor Meja
            <input
              type="number"
              min={1}
              step={1}
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              className="mt-1 block w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Jumlah Kursi
            <input
              type="number"
              min={1}
              step={1}
              value={seats}
              onChange={(e) => setSeats(e.target.value)}
              className="mt-1 block w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {saving ? "Menyimpan..." : "+ Tambah Meja"}
          </button>
        </form>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Memuat meja...</p>
      ) : tables.length === 0 ? (
        <p className="text-sm text-slate-400">Belum ada meja terdaftar.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tables.map((table) => {
            const url = publicOrderUrl(table.qrToken);
            return (
              <article
                key={table.id}
                className={`rounded-xl border p-4 shadow-sm ${
                  table.status === "Terisi"
                    ? "border-amber-300 bg-amber-50"
                    : "border-emerald-200 bg-emerald-50/60"
                }`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-lg font-bold text-slate-900">Meja {table.number}</p>
                    <p className="text-xs text-slate-500">{table.seats} kursi</p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      table.status === "Terisi"
                        ? "bg-amber-200 text-amber-800"
                        : "bg-emerald-200 text-emerald-800"
                    }`}
                  >
                    {table.status}
                  </span>
                </div>

                {table.activeOrders.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-xs text-slate-600">
                    {table.activeOrders.map((order) => (
                      <li key={order.id}>
                        {order.code} · {order.status}
                      </li>
                    ))}
                  </ul>
                )}

                {qrSelfOrder && (
                  <div className="mt-3 flex items-start gap-3 rounded-lg bg-white/70 p-3">
                    <QrImage value={url} />
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="font-semibold text-slate-700">QR Pesan Mandiri</p>
                      <p className="mt-1 break-all text-[10px] text-slate-500">{url}</p>
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-block rounded border border-brand-300 px-2 py-1 text-[11px] font-medium text-brand-700 hover:bg-brand-50"
                      >
                        Buka Halaman QR
                      </a>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

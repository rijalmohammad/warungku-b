import { useEffect, useState, type FormEvent } from "react";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface MenuItem {
  id: number;
  name: string;
  price: number;
  description: string | null;
  photoUrl: string | null;
  soldOut: boolean;
  categoryId: number | null;
}

interface MenuManagementProps {
  token: string;
  roles: string[];
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function MenuManagement({ token, roles }: MenuManagementProps) {
  const isOwner = roles.includes("OWNER");
  const isCashier = roles.includes("CASHIER");
  const canToggleSoldOut = isOwner || isCashier;

  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const authHeaders = { Authorization: `Bearer ${token}` };

  const loadItems = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/menu-items`, { headers: authHeaders });
      if (!res.ok) throw new Error("Gagal memuat menu.");
      setItems(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat menu.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/menu-items`, {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          price: Number(price),
          description: description.trim() ? description.trim() : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Gagal menambah menu.");
      setItems((prev) => [...prev, data]);
      setName("");
      setPrice("");
      setDescription("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menambah menu.");
    } finally {
      setSaving(false);
    }
  };

  const toggleSoldOut = async (item: MenuItem) => {
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/menu-items/${item.id}`, {
        method: "PATCH",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ soldOut: !item.soldOut }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Gagal mengubah status.");
      setItems((prev) => prev.map((it) => (it.id === item.id ? data : it)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah status.");
    }
  };

  const handleDelete = async (item: MenuItem) => {
    if (!window.confirm(`Hapus "${item.name}" dari menu?`)) return;
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/menu-items/${item.id}`, {
        method: "DELETE",
        headers: authHeaders,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "Gagal menghapus menu.");
      }
      setItems((prev) => prev.filter((it) => it.id !== item.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus menu.");
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">Pengaturan Menu</h2>
        <button
          type="button"
          onClick={() => void loadItems()}
          className="rounded-lg border border-slate-300 px-3 py-1 text-sm text-slate-600 hover:bg-slate-50"
        >
          Muat Ulang
        </button>
      </div>

      {error && (
        <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
      )}

      {isOwner && (
        <form onSubmit={handleCreate} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            type="text"
            placeholder="Nama menu"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
          />
          <input
            type="number"
            min={1}
            step={1}
            placeholder="Harga (IDR)"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
          />
          <input
            type="text"
            placeholder="Deskripsi (opsional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
          />
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {saving ? "Menyimpan..." : "Tambah Menu"}
          </button>
        </form>
      )}

      {loading ? (
        <p className="mt-4 text-sm text-slate-500">Memuat menu...</p>
      ) : items.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">Belum ada item menu.</p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-200">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium text-slate-900">
                  {item.name}{" "}
                  {item.soldOut && (
                    <span className="ml-1 rounded bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
                      Habis
                    </span>
                  )}
                </p>
                <p className="text-sm text-slate-500">
                  {formatRupiah(item.price)}
                  {item.description ? ` · ${item.description}` : ""}
                </p>
              </div>
              <div className="flex gap-2">
                {canToggleSoldOut && (
                  <button
                    type="button"
                    onClick={() => void toggleSoldOut(item)}
                    className="rounded-lg border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    {item.soldOut ? "Tandai Tersedia" : "Tandai Habis"}
                  </button>
                )}
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(item)}
                    className="rounded-lg border border-red-200 px-3 py-1 text-sm text-red-600 hover:bg-red-50"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

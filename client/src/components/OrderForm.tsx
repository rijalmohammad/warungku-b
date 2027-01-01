import { useEffect, useMemo, useState, type FormEvent } from "react";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface MenuItem {
  id: number;
  name: string;
  price: number;
  soldOut: boolean;
}

export interface EditableOrder {
  id: number;
  code: string;
  customerName: string | null;
  orderItems: Array<{ menuItemId: number; quantity: number; note: string | null }>;
}

interface OrderFormProps {
  token: string;
  order?: EditableOrder | null;
  onSaved: () => void;
  onCancel: () => void;
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function OrderForm({ token, order, onSaved, onCancel }: OrderFormProps) {
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [customerName, setCustomerName] = useState(order?.customerName ?? "");
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const initialQuantities: Record<number, number> = {};
    const initialNotes: Record<number, string> = {};
    for (const item of order?.orderItems ?? []) {
      initialQuantities[item.menuItemId] = item.quantity;
      if (item.note) initialNotes[item.menuItemId] = item.note;
    }
    setQuantities(initialQuantities);
    setNotes(initialNotes);

    fetch(`${API_BASE}/api/menu-items`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Gagal memuat menu.");
        return res.json();
      })
      .then((data: MenuItem[]) => setMenu(data))
      .catch((err) => setError(err instanceof Error ? err.message : "Gagal memuat menu."))
      .finally(() => setLoading(false));
  }, [token, order]);

  const selectedItems = useMemo(
    () =>
      menu
        .map((item) => ({ ...item, quantity: quantities[item.id] ?? 0 }))
        .filter((item) => item.quantity > 0),
    [menu, quantities]
  );

  const total = useMemo(
    () => selectedItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [selectedItems]
  );

  const setQuantity = (menuItemId: number, raw: string) => {
    const value = Math.max(0, Math.floor(Number(raw) || 0));
    setQuantities((prev) => ({ ...prev, [menuItemId]: value }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!customerName.trim()) {
      setError("Nama pelanggan wajib diisi untuk pesanan bawa pulang.");
      return;
    }
    if (selectedItems.length === 0) {
      setError("Pilih minimal satu item menu.");
      return;
    }

    setSaving(true);
    try {
      const items = selectedItems.map((item) => ({
        menuItemId: item.id,
        quantity: item.quantity,
        note: notes[item.id]?.trim() ? notes[item.id].trim() : null,
      }));

      const url = order ? `${API_BASE}/api/orders/${order.id}` : `${API_BASE}/api/orders`;
      const method = order ? "PATCH" : "POST";
      const body = order
        ? { items }
        : { channel: "TAKEAWAY", customerName: customerName.trim(), items };

      const res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Gagal menyimpan pesanan.");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan pesanan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-brand-200 bg-brand-50/40 p-5"
    >
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-lg font-semibold text-slate-900">
          {order ? `Ubah Pesanan ${order.code}` : "Pesanan Baru (Bawa Pulang)"}
        </h3>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-slate-300 px-3 py-1 text-sm text-slate-600 hover:bg-white"
        >
          Tutup
        </button>
      </div>

      {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <label className="mt-4 block max-w-sm text-sm font-medium text-slate-700">
        Nama Pelanggan
        <input
          type="text"
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          disabled={Boolean(order)}
          placeholder="mis. Budi"
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500 disabled:bg-slate-100"
        />
      </label>

      {loading ? (
        <p className="mt-4 text-sm text-slate-500">Memuat menu...</p>
      ) : (
        <div className="mt-4 space-y-2">
          {menu.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3"
            >
              <div className="min-w-[180px] flex-1">
                <p className="font-medium text-slate-900">
                  {item.name}
                  {item.soldOut && (
                    <span className="ml-2 rounded bg-red-100 px-2 py-0.5 text-xs text-red-700">
                      Habis
                    </span>
                  )}
                </p>
                <p className="text-sm text-slate-500">{formatRupiah(item.price)}</p>
              </div>
              <input
                type="number"
                min={0}
                step={1}
                value={quantities[item.id] ?? 0}
                disabled={item.soldOut}
                onChange={(e) => setQuantity(item.id, e.target.value)}
                aria-label={`Jumlah ${item.name}`}
                className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-100"
              />
              <input
                type="text"
                placeholder="Catatan"
                value={notes[item.id] ?? ""}
                disabled={item.soldOut || (quantities[item.id] ?? 0) === 0}
                onChange={(e) =>
                  setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                }
                className="w-40 rounded-lg border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-100"
              />
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Total estimasi: <span className="font-semibold text-slate-900">{formatRupiah(total)}</span>
        </p>
        <button
          type="submit"
          disabled={saving || loading}
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {saving ? "Menyimpan..." : order ? "Simpan Perubahan" : "Buat Pesanan"}
        </button>
      </div>
    </form>
  );
}

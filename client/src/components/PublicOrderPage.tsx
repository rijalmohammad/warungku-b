import { useEffect, useMemo, useState, type FormEvent } from "react";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface PublicMenu {
  table: { id: number; number: number; seats: number };
  outlet: { name: string; address: string };
  menu: Array<{
    id: number;
    name: string;
    price: number;
    description: string | null;
    soldOut: boolean;
  }>;
}

interface CreatedOrder {
  id: number;
  code: string;
  status: string;
  total: number;
  table: { id: number; number: number };
}

interface PublicOrderPageProps {
  token: string;
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function PublicOrderPage({ token }: PublicOrderPageProps) {
  const [data, setData] = useState<PublicMenu | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [customerName, setCustomerName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedOrder | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/api/public/tables/${encodeURIComponent(token)}/menu`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.message || "Menu tidak dapat dimuat.");
        return body as PublicMenu;
      })
      .then((body) => setData(body))
      .catch((err) => setLoadError(err instanceof Error ? err.message : "Menu tidak dapat dimuat."))
      .finally(() => setLoading(false));
  }, [token]);

  const selectedItems = useMemo(
    () =>
      (data?.menu ?? [])
        .map((item) => ({ ...item, quantity: quantities[item.id] ?? 0 }))
        .filter((item) => item.quantity > 0),
    [data, quantities]
  );

  const total = useMemo(
    () => selectedItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [selectedItems]
  );

  const setQuantity = (menuItemId: number, raw: string) => {
    const value = Math.max(0, Math.min(99, Math.floor(Number(raw) || 0)));
    setQuantities((prev) => ({ ...prev, [menuItemId]: value }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (selectedItems.length === 0) {
      setSubmitError("Pilih minimal satu menu.");
      return;
    }
    setSubmitting(true);
    try {
      const items = selectedItems.map((item) => ({
        menuItemId: item.id,
        quantity: item.quantity,
        note: notes[item.id]?.trim() ? notes[item.id].trim() : null,
      }));
      const res = await fetch(
        `${API_BASE}/api/public/tables/${encodeURIComponent(token)}/orders`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(customerName.trim() ? { customerName: customerName.trim() } : {}),
            items,
          }),
        }
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || "Gagal mengirim pesanan.");
      setCreated(body as CreatedOrder);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Gagal mengirim pesanan.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">Memuat menu...</p>
      </main>
    );
  }

  if (loadError || !data) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-slate-900">QR Tidak Valid</h1>
          <p className="mt-2 text-sm text-red-600">{loadError ?? "Menu tidak ditemukan."}</p>
        </div>
      </main>
    );
  }

  if (created) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 text-center shadow-sm">
          <p className="text-sm font-semibold uppercase tracking-widest text-brand-600">
            Pesanan Terkirim
          </p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">{created.code}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {data.outlet.name} · Meja {created.table.number}
          </p>
          <p className="mt-4 text-sm text-slate-700">
            Total: <span className="font-semibold">{formatRupiah(created.total)}</span>
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Status: <span className="font-medium">{created.status}</span>
          </p>
          <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-700">
            Tunjukkan kode pesanan ini ke kasir. Pembayaran dilakukan di kasir.
          </p>
          <button
            type="button"
            onClick={() => {
              setCreated(null);
              setQuantities({});
              setNotes({});
            }}
            className="mt-5 w-full rounded-lg bg-brand-600 py-2 text-sm font-medium text-white"
          >
            Pesan Lagi
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col px-4 py-8">
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
          Pesan Mandiri QR
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">{data.outlet.name}</h1>
        <p className="text-sm text-slate-500">{data.outlet.address}</p>
        <p className="mt-2 inline-block rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700">
          Meja {data.table.number} · {data.table.seats} kursi
        </p>
      </header>

      <form onSubmit={handleSubmit} className="space-y-4">
        {submitError && (
          <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{submitError}</p>
        )}

        <label className="block text-sm font-medium text-slate-700">
          Nama Pemesan (opsional)
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="mis. Rian"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />
        </label>

        <div className="space-y-2">
          {data.menu.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3"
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
                {item.description && (
                  <p className="text-xs text-slate-500">{item.description}</p>
                )}
                <p className="text-sm text-slate-600">{formatRupiah(item.price)}</p>
              </div>
              <input
                type="number"
                min={0}
                max={99}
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
                onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                className="w-36 rounded-lg border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-100"
              />
            </div>
          ))}
        </div>

        <div className="sticky bottom-0 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-lg">
          <p className="text-sm text-slate-600">
            Total: <span className="font-semibold text-slate-900">{formatRupiah(total)}</span>
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {submitting ? "Mengirim..." : "Kirim Pesanan"}
          </button>
        </div>
      </form>
    </main>
  );
}

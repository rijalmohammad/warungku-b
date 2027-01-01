import { useEffect, useMemo, useState, type FormEvent } from "react";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface MenuItem {
  id: number;
  name: string;
  price: number;
  soldOut: boolean;
}

interface TableOption {
  id: number;
  number: number;
  seats: number;
  status: string;
}

export interface FeatureFlags {
  channels: string[];
  tableManagement: boolean;
  paymentTiming: string;
  kitchenDisplay: boolean;
  qrSelfOrder: boolean;
}

const DEFAULT_FEATURES: FeatureFlags = {
  channels: ["TAKEAWAY"],
  tableManagement: false,
  paymentTiming: "PAY_FIRST",
  kitchenDisplay: false,
  qrSelfOrder: false,
};

export interface EditableOrder {
  id: number;
  code: string;
  channel: string;
  customerName: string | null;
  tableId?: number | null;
  table?: { id: number; number: number } | null;
  deliveryInfo?: {
    recipientName: string;
    phone: string;
    address: string;
    fee: number;
  } | null;
  orderItems: Array<{ menuItemId: number; quantity: number; note: string | null }>;
}

interface OrderFormProps {
  token: string;
  order?: EditableOrder | null;
  features?: FeatureFlags;
  onSaved: () => void;
  onCancel: () => void;
}

const CHANNEL_LABEL: Record<string, string> = {
  TAKEAWAY: "Bawa Pulang",
  DINE_IN: "Makan di Tempat",
  DELIVERY: "Pesan Antar",
};

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function OrderForm({
  token,
  order,
  features = DEFAULT_FEATURES,
  onSaved,
  onCancel,
}: OrderFormProps) {
  const availableChannels = features.channels.length > 0 ? features.channels : ["TAKEAWAY"];
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<TableOption[]>([]);
  const [channel, setChannel] = useState<string>(
    order?.channel && availableChannels.includes(order.channel)
      ? order.channel
      : availableChannels[0]
  );
  const [customerName, setCustomerName] = useState(order?.customerName ?? "");
  const [tableId, setTableId] = useState(
    order?.tableId ? String(order.tableId) : order?.table?.id ? String(order.table.id) : ""
  );
  const [recipientName, setRecipientName] = useState(order?.deliveryInfo?.recipientName ?? "");
  const [phone, setPhone] = useState(order?.deliveryInfo?.phone ?? "");
  const [address, setAddress] = useState(order?.deliveryInfo?.address ?? "");
  const [deliveryFee, setDeliveryFee] = useState(
    order?.deliveryInfo ? String(order.deliveryInfo.fee) : "0"
  );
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

    const headers = { Authorization: `Bearer ${token}` };
    const menuReq = fetch(`${API_BASE}/api/menu-items`, { headers }).then((res) => {
      if (!res.ok) throw new Error("Gagal memuat menu.");
      return res.json();
    });
    const tablesReq = features.tableManagement
      ? fetch(`${API_BASE}/api/tables`, { headers })
          .then((res) => (res.ok ? res.json() : []))
          .catch(() => [])
      : Promise.resolve([]);

    Promise.all([menuReq, tablesReq])
      .then(([menuData, tableData]) => {
        setMenu(menuData as MenuItem[]);
        setTables(tableData as TableOption[]);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Gagal memuat menu."))
      .finally(() => setLoading(false));
  }, [token, order, features.tableManagement]);

  const selectedItems = useMemo(
    () =>
      menu
        .map((item) => ({ ...item, quantity: quantities[item.id] ?? 0 }))
        .filter((item) => item.quantity > 0),
    [menu, quantities]
  );

  const parsedFee = Number(deliveryFee) || 0;
  const total = useMemo(
    () =>
      selectedItems.reduce((sum, item) => sum + item.price * item.quantity, 0) +
      (channel === "DELIVERY" ? Math.max(0, parsedFee) : 0),
    [selectedItems, channel, parsedFee]
  );

  const setQuantity = (menuItemId: number, raw: string) => {
    const value = Math.max(0, Math.floor(Number(raw) || 0));
    setQuantities((prev) => ({ ...prev, [menuItemId]: value }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (selectedItems.length === 0) {
      setError("Pilih minimal satu item menu.");
      return;
    }

    if (order) {
      // Ubah hanya item; kanal/metadata tetap.
    } else if (channel === "TAKEAWAY" && !customerName.trim()) {
      setError("Nama pelanggan wajib diisi untuk pesanan bawa pulang.");
      return;
    } else if (channel === "DINE_IN" && !tableId) {
      setError("Pilih meja untuk pesanan makan di tempat.");
      return;
    } else if (channel === "DELIVERY") {
      if (!recipientName.trim() || !phone.trim() || !address.trim()) {
        setError("Data penerima, telepon, dan alamat wajib diisi untuk pesan antar.");
        return;
      }
      if (!Number.isInteger(parsedFee) || parsedFee < 0) {
        setError("Ongkos kirim harus berupa bilangan bulat >= 0.");
        return;
      }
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
      let body: Record<string, unknown>;
      if (order) {
        body = { items };
      } else if (channel === "DINE_IN") {
        body = { channel, tableId: Number(tableId), items };
      } else if (channel === "DELIVERY") {
        body = {
          channel,
          deliveryInfo: {
            recipientName: recipientName.trim(),
            phone: phone.trim(),
            address: address.trim(),
            fee: parsedFee,
          },
          items,
        };
      } else {
        body = { channel: "TAKEAWAY", customerName: customerName.trim(), items };
      }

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
          {order
            ? `Ubah Pesanan ${order.code}`
            : `Pesanan Baru (${CHANNEL_LABEL[channel] ?? channel})`}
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

      {!order && availableChannels.length > 1 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {availableChannels.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setChannel(option)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                channel === option
                  ? "bg-brand-600 text-white"
                  : "border border-slate-300 bg-white text-slate-700"
              }`}
            >
              {CHANNEL_LABEL[option] ?? option}
            </button>
          ))}
        </div>
      )}

      {!order && channel === "TAKEAWAY" && (
        <label className="mt-4 block max-w-sm text-sm font-medium text-slate-700">
          Nama Pelanggan
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="mis. Budi"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
          />
        </label>
      )}

      {!order && channel === "DINE_IN" && (
        <label className="mt-4 block max-w-sm text-sm font-medium text-slate-700">
          Meja
          <select
            value={tableId}
            onChange={(e) => setTableId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
          >
            <option value="">— Pilih Meja —</option>
            {tables.map((table) => (
              <option key={table.id} value={table.id}>
                Meja {table.number} ({table.seats} kursi) — {table.status}
              </option>
            ))}
          </select>
        </label>
      )}

      {!order && channel === "DELIVERY" && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">
            Nama Penerima
            <input
              type="text"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder="mis. Siti"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Nomor Telepon
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="08123456789"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
            />
          </label>
          <label className="text-sm font-medium text-slate-700 sm:col-span-2">
            Alamat Pengantaran
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Jl. Mawar No. 5"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Ongkos Kirim (Rp)
            <input
              type="number"
              min={0}
              step={1}
              value={deliveryFee}
              onChange={(e) => setDeliveryFee(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
            />
          </label>
        </div>
      )}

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

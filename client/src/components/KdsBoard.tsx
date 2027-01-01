import { useEffect, useState } from "react";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

type OrderStatus = "NEW" | "PREPARING" | "READY" | "COMPLETED" | "CANCELLED";

interface KdsOrderItem {
  id: number;
  menuItemId: number;
  quantity: number;
  unitPrice: number;
  note: string | null;
  menuItem?: { name: string } | null;
}

interface KdsOrder {
  id: number;
  code: string;
  channel: string;
  status: OrderStatus;
  source?: "STAFF" | "QR";
  customerName: string | null;
  total: number;
  createdAt: string;
  table?: { id: number; number: number } | null;
  orderItems: KdsOrderItem[];
}

interface KdsBoardProps {
  token: string;
  roles: string[];
}

const COLUMNS: Array<{ status: OrderStatus; title: string; hint: string }> = [
  { status: "NEW", title: "Pesanan Baru", hint: "Mulai masak" },
  { status: "PREPARING", title: "Sedang Dimasak", hint: "Tandai siap" },
  { status: "READY", title: "Siap Diambil", hint: "Menunggu kasir" },
];

export default function KdsBoard({ token, roles }: KdsBoardProps) {
  const canAdvance = roles.includes("KITCHEN") || roles.includes("CASHIER") || roles.includes("OWNER");
  const [orders, setOrders] = useState<KdsOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);

  const loadQueue = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/orders?status=NEW,PREPARING,READY`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Gagal memuat antrean dapur.");
      setOrders(await res.json());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat antrean dapur.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    const es = new EventSource(`${API_BASE}/api/events?token=${encodeURIComponent(token)}`);
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.addEventListener("order_updated", () => void loadQueue());
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const advance = async (order: KdsOrder, status: "PREPARING" | "READY") => {
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/orders/${order.id}/status`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Gagal mengubah status.");
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah status.");
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Layar Dapur (KDS)</h2>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              connected ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"
            }`}
          >
            {connected ? "Realtime aktif" : "Realtime terputus"}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void loadQueue()}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
        >
          Muat Ulang
        </button>
      </div>

      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {loading ? (
        <p className="text-sm text-slate-500">Memuat antrean dapur...</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {COLUMNS.map((column) => {
            const columnOrders = orders.filter((order) => order.status === column.status);
            return (
              <div key={column.status} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-700">{column.title}</h3>
                  <span className="rounded-full bg-white px-2 text-xs text-slate-500">
                    {columnOrders.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {columnOrders.length === 0 && (
                    <p className="text-xs text-slate-400">Tidak ada pesanan.</p>
                  )}
                  {columnOrders.map((order) => (
                    <article
                      key={order.id}
                      className={`rounded-lg border bg-white p-3 shadow-sm ${
                        order.source === "QR"
                          ? "border-indigo-300 ring-1 ring-indigo-200"
                          : "border-slate-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900">{order.code}</p>
                        <div className="flex items-center gap-1">
                          {order.source === "QR" && (
                            <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                              QR
                            </span>
                          )}
                          {order.table && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              Meja {order.table.number}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {order.customerName ?? "-"} ·{" "}
                        {new Date(order.createdAt).toLocaleTimeString("id-ID", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                      <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-sm text-slate-800">
                        {order.orderItems.map((item) => (
                          <li key={item.id}>
                            <span className="font-semibold">{item.quantity}x</span>{" "}
                            {item.menuItem?.name ?? `Menu #${item.menuItemId}`}
                            {item.note && (
                              <span className="block text-xs text-amber-700">Catatan: {item.note}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                      {canAdvance && column.status !== "READY" && (
                        <button
                          type="button"
                          onClick={() =>
                            void advance(order, column.status === "NEW" ? "PREPARING" : "READY")
                          }
                          className={`mt-3 w-full rounded-lg px-3 py-1.5 text-xs font-medium text-white ${
                            column.status === "NEW" ? "bg-amber-600" : "bg-emerald-600"
                          }`}
                        >
                          {column.hint}
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

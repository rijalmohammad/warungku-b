import { useEffect, useState } from "react";
import OrderForm, { type EditableOrder, type FeatureFlags } from "./OrderForm";
import PaymentModal from "./PaymentModal";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

type OrderStatus = "NEW" | "PREPARING" | "READY" | "COMPLETED" | "CANCELLED";

interface OrderItem {
  id: number;
  menuItemId: number;
  quantity: number;
  unitPrice: number;
  note: string | null;
  menuItem?: { name: string } | null;
}

interface Order {
  id: number;
  code: string;
  channel: string;
  status: OrderStatus;
  source?: "STAFF" | "QR";
  customerName: string | null;
  total: number;
  createdAt: string;
  orderItems: OrderItem[];
  payments?: Array<{ amount: number }>;
  table?: { id: number; number: number } | null;
  deliveryInfo?: {
    recipientName: string;
    phone: string;
    address: string;
    fee: number;
  } | null;
}

interface OrderBoardProps {
  token: string;
  roles: string[];
  features?: FeatureFlags;
}

const CHANNEL_LABEL: Record<string, string> = {
  TAKEAWAY: "Bawa Pulang",
  DINE_IN: "Makan di Tempat",
  DELIVERY: "Pesan Antar",
};

const COLUMNS: Array<{ status: OrderStatus; title: string }> = [
  { status: "NEW", title: "Baru" },
  { status: "PREPARING", title: "Diproses" },
  { status: "READY", title: "Siap" },
  { status: "COMPLETED", title: "Selesai" },
];

const STATUS_LABEL: Record<OrderStatus, string> = {
  NEW: "Baru",
  PREPARING: "Diproses",
  READY: "Siap",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
};

const NEXT_STATUS: Partial<Record<OrderStatus, { status: OrderStatus; label: string }>> = {
  NEW: { status: "PREPARING", label: "Proses" },
  PREPARING: { status: "READY", label: "Tandai Siap" },
  READY: { status: "COMPLETED", label: "Selesaikan" },
};

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function OrderBoard({ token, roles, features }: OrderBoardProps) {
  const canEdit = roles.includes("CASHIER") || roles.includes("OWNER");
  const canCancel = canEdit;

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Order | null>(null);
  const [paying, setPaying] = useState<Order | null>(null);

  const loadOrders = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/orders`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Gagal memuat pesanan.");
      setOrders(await res.json());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat pesanan.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const es = new EventSource(
      `${API_BASE}/api/events?token=${encodeURIComponent(token)}`
    );
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.addEventListener("order_updated", () => {
      void loadOrders();
    });
    return () => {
      es.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const changeStatus = async (order: Order, status: OrderStatus, cancelReason?: string) => {
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/orders/${order.id}/status`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(cancelReason ? { status, cancelReason } : { status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Gagal mengubah status.");
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah status.");
    }
  };

  const handleCancel = (order: Order) => {
    const reason = window.prompt(`Alasan membatalkan pesanan ${order.code}:`);
    if (!reason?.trim()) return;
    void changeStatus(order, "CANCELLED", reason.trim());
  };

  const handleSaved = () => {
    setFormOpen(false);
    setEditing(null);
    void loadOrders();
  };

  const cancelledOrders = orders.filter((order) => order.status === "CANCELLED");

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Papan Pesanan</h2>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              connected ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"
            }`}
          >
            {connected ? "Realtime aktif" : "Realtime terputus"}
          </span>
        </div>
        {canEdit && !formOpen && !editing && (
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white"
          >
            + Pesanan Baru
          </button>
        )}
      </div>

      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {(formOpen || editing) && (
        <OrderForm
          token={token}
          features={features}
          order={editing ? (editing as EditableOrder) : null}
          onSaved={handleSaved}
          onCancel={() => {
            setFormOpen(false);
            setEditing(null);
          }}
        />
      )}

      {paying && (
        <PaymentModal
          token={token}
          order={paying}
          onPaid={() => void loadOrders()}
          onClose={() => setPaying(null)}
        />
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Memuat pesanan...</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {COLUMNS.map((column) => {
            const columnOrders = orders.filter((order) => order.status === column.status);
            return (
              <div
                key={column.status}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3"
              >
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-700">{column.title}</h3>
                  <span className="rounded-full bg-white px-2 text-xs text-slate-500">
                    {columnOrders.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {columnOrders.length === 0 && (
                    <p className="text-xs text-slate-400">Belum ada pesanan.</p>
                  )}
                  {columnOrders.map((order) => {
                    const paid = (order.payments ?? []).reduce(
                      (sum, payment) => sum + payment.amount,
                      0
                    );
                    const isPaid = paid >= order.total;
                    return (
                    <article
                      key={order.id}
                      className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm"
                    >
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-slate-900">{order.code}</p>
                        <span className="text-xs text-slate-500">
                          {order.customerName ??
                            order.deliveryInfo?.recipientName ??
                            (order.table ? `Meja ${order.table.number}` : "-")}
                        </span>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-slate-500">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          {CHANNEL_LABEL[order.channel] ?? order.channel}
                        </span>
                        {order.source === "QR" && (
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                            QR
                          </span>
                        )}
                        {order.table && (
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                            Meja {order.table.number}
                          </span>
                        )}
                        {order.deliveryInfo && (
                          <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
                            {order.deliveryInfo.recipientName} · {order.deliveryInfo.phone}
                          </span>
                        )}
                      </p>
                      {order.deliveryInfo && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          {order.deliveryInfo.address} (ongkir{" "}
                          {formatRupiah(order.deliveryInfo.fee)})
                        </p>
                      )}
                      <p className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                        {new Date(order.createdAt).toLocaleTimeString("id-ID", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            isPaid
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-amber-100 text-amber-700"
                          }`}
                        >
                          {isPaid ? "Lunas" : "Belum Bayar"}
                        </span>
                      </p>
                      <ul className="mt-2 space-y-0.5 text-xs text-slate-600">
                        {order.orderItems.map((item) => (
                          <li key={item.id}>
                            {item.quantity}x {item.menuItem?.name ?? `menu #${item.menuItemId}`}
                            {item.note ? ` (${item.note})` : ""}
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-sm font-semibold text-slate-900">
                        {formatRupiah(order.total)}
                      </p>
                      {canEdit && order.status !== "CANCELLED" && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {!isPaid && (
                            <button
                              type="button"
                              onClick={() => {
                                setFormOpen(false);
                                setEditing(null);
                                setPaying(order);
                              }}
                              className="rounded bg-emerald-600 px-2 py-1 text-xs font-medium text-white"
                            >
                              Bayar
                            </button>
                          )}
                          {NEXT_STATUS[order.status] && (() => {
                            const next = NEXT_STATUS[order.status]!;
                            const blockedByPayLater =
                              features?.paymentTiming === "PAY_LATER" &&
                              next.status === "COMPLETED" &&
                              !isPaid;
                            return (
                              <button
                                type="button"
                                disabled={blockedByPayLater}
                                title={
                                  blockedByPayLater
                                    ? "Pesanan harus lunas sebelum diselesaikan (Bayar di Akhir)."
                                    : undefined
                                }
                                onClick={() => void changeStatus(order, next.status)}
                                className="rounded bg-brand-600 px-2 py-1 text-xs font-medium text-white disabled:opacity-40"
                              >
                                {next.label}
                              </button>
                            );
                          })()}
                          {order.status === "NEW" && (
                            <button
                              type="button"
                              onClick={() => {
                                setFormOpen(false);
                                setEditing(order);
                              }}
                              className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700"
                            >
                              Ubah
                            </button>
                          )}
                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => handleCancel(order)}
                              className="rounded border border-red-200 px-2 py-1 text-xs text-red-600"
                            >
                              Batalkan
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {cancelledOrders.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3">
          <h3 className="text-sm font-semibold text-red-700">
            Dibatalkan ({cancelledOrders.length})
          </h3>
          <ul className="mt-2 space-y-1 text-xs text-red-700">
            {cancelledOrders.map((order) => (
              <li key={order.id}>
                <span className="font-semibold">{order.code}</span> —{" "}
                {order.customerName ?? "-"} · {STATUS_LABEL[order.status]}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

import { useState, type FormEvent } from "react";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface PaymentModalOrder {
  id: number;
  code: string;
  customerName: string | null;
  total: number;
  payments?: Array<{ amount: number }>;
}

interface PaymentReceipt {
  outletName: string;
  outletAddress: string;
  orderCode: string;
  paidAt: string;
  items: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    note: string | null;
    subtotal: number;
  }>;
  total: number;
  paidAmount: number;
  cashReceived: number | null;
  change: number;
  isPaidInFull: boolean;
}

interface PaymentResult {
  paymentId: number;
  orderId: number;
  total: number;
  paidAmount: number;
  cashReceived: number | null;
  change: number;
  isPaidInFull: boolean;
  receipt: PaymentReceipt;
}

interface PaymentModalProps {
  token: string;
  order: PaymentModalOrder;
  onPaid: () => void;
  onClose: () => void;
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function PaymentModal({ token, order, onPaid, onClose }: PaymentModalProps) {
  const alreadyPaid = (order.payments ?? []).reduce((sum, p) => sum + p.amount, 0);
  const remaining = Math.max(0, order.total - alreadyPaid);

  const [cashReceived, setCashReceived] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PaymentResult | null>(null);

  const parsedCash = Number(cashReceived);
  const changePreview =
    Number.isFinite(parsedCash) && parsedCash >= remaining ? parsedCash - remaining : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!Number.isInteger(parsedCash) || parsedCash < remaining) {
      setError("Uang tunai yang diterima kurang dari total tagihan.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/orders/${order.id}/payments`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          method: "CASH",
          amount: remaining,
          cashReceived: parsedCash,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Gagal mencatat pembayaran.");
      setResult(data);
      onPaid();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mencatat pembayaran.");
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    const receipt = result.receipt;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
          <div className="text-center">
            <p className="text-sm font-semibold uppercase tracking-widest text-brand-600">
              Struk Digital
            </p>
            <h3 className="mt-1 text-xl font-bold text-slate-900">{receipt.outletName}</h3>
            <p className="text-xs text-slate-500">{receipt.outletAddress}</p>
            <p className="mt-2 text-sm text-slate-600">
              Kode Pesanan: <span className="font-semibold">{receipt.orderCode}</span>
            </p>
            <p className="text-xs text-slate-500">
              {new Date(receipt.paidAt).toLocaleString("id-ID")}
            </p>
          </div>

          <ul className="mt-4 divide-y divide-slate-200 border-y border-slate-200 py-2 text-sm">
            {receipt.items.map((item, index) => (
              <li key={`${item.name}-${index}`} className="flex justify-between gap-2 py-1.5">
                <span className="text-slate-700">
                  {item.quantity}x {item.name}
                  {item.note ? <span className="text-slate-400"> ({item.note})</span> : null}
                </span>
                <span className="text-slate-900">{formatRupiah(item.subtotal)}</span>
              </li>
            ))}
          </ul>

          <dl className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-600">Total</dt>
              <dd className="font-semibold text-slate-900">{formatRupiah(receipt.total)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-600">Tunai Diterima</dt>
              <dd className="text-slate-900">{formatRupiah(receipt.cashReceived ?? 0)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-600">Kembalian</dt>
              <dd className="font-semibold text-emerald-700">{formatRupiah(receipt.change)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-600">Status</dt>
              <dd
                className={`font-semibold ${
                  receipt.isPaidInFull ? "text-emerald-700" : "text-amber-600"
                }`}
              >
                {receipt.isPaidInFull ? "Lunas" : "Belum Lunas"}
              </dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={onClose}
            className="mt-5 w-full rounded-lg bg-brand-600 py-2 text-sm font-medium text-white"
          >
            Tutup Struk
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              Pembayaran Tunai — {order.code}
            </h3>
            <p className="text-sm text-slate-500">{order.customerName ?? "-"}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-3 py-1 text-sm text-slate-600"
          >
            Tutup
          </button>
        </div>

        {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        <dl className="mt-4 space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-600">Total Pesanan</dt>
            <dd className="font-semibold text-slate-900">{formatRupiah(order.total)}</dd>
          </div>
          {alreadyPaid > 0 && (
            <div className="flex justify-between">
              <dt className="text-slate-600">Sudah Dibayar</dt>
              <dd className="text-slate-900">{formatRupiah(alreadyPaid)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-slate-600">Sisa Tagihan</dt>
            <dd className="font-semibold text-slate-900">{formatRupiah(remaining)}</dd>
          </div>
        </dl>

        <label className="mt-4 block text-sm font-medium text-slate-700">
          Uang Tunai Diterima
          <input
            type="number"
            min={remaining}
            step={1}
            value={cashReceived}
            onChange={(e) => setCashReceived(e.target.value)}
            placeholder={String(remaining)}
            required
            autoFocus
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-brand-500"
          />
        </label>

        <div className="mt-3 flex flex-wrap gap-2">
          {[remaining, 20000, 50000, 100000].map((amount) => (
            <button
              key={amount}
              type="button"
              onClick={() => setCashReceived(String(amount))}
              className="rounded-lg border border-slate-300 px-3 py-1 text-xs text-slate-700 hover:bg-slate-50"
            >
              {formatRupiah(amount)}
            </button>
          ))}
        </div>

        <p className="mt-4 text-sm text-slate-600">
          Kembalian:{" "}
          <span className="font-semibold text-slate-900">{formatRupiah(changePreview)}</span>
        </p>

        <button
          type="submit"
          disabled={submitting}
          className="mt-5 w-full rounded-lg bg-brand-600 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {submitting ? "Memproses..." : "Bayar & Cetak Struk"}
        </button>
      </form>
    </div>
  );
}

import { useEffect, useState, type FormEvent } from "react";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface SalesReport {
  totalOrders: number;
  totalRevenue: number;
  revenueByMethod: Record<string, number>;
  revenueByChannel: Record<string, number>;
  topItems: Array<{ name: string; quantitySold: number; revenue: number }>;
}

interface SalesReportProps {
  token: string;
}

function today(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function SalesReport({ token }: SalesReportProps) {
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [report, setReport] = useState<SalesReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = async (fromDate: string, toDate: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE}/api/reports/sales?from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Gagal memuat laporan.");
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat laporan.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReport(from, to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadReport(from, to);
  };

  const methodEntries = report ? Object.entries(report.revenueByMethod) : [];
  const channelEntries = report ? Object.entries(report.revenueByChannel) : [];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Laporan Penjualan Harian</h2>
        <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
          />
          <span className="text-sm text-slate-500">s/d</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
          />
          <button
            type="submit"
            className="rounded-lg bg-brand-600 px-4 py-1.5 text-sm font-medium text-white"
          >
            Tampilkan
          </button>
        </form>
      </div>

      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {loading ? (
        <p className="text-sm text-slate-500">Memuat laporan...</p>
      ) : report ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">Total Pesanan</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{report.totalOrders}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">Total Pendapatan</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {formatRupiah(report.totalRevenue)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-700">Pendapatan per Metode</h3>
              {methodEntries.length === 0 ? (
                <p className="mt-2 text-sm text-slate-400">Belum ada pembayaran.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {methodEntries.map(([method, amount]) => (
                    <li key={method} className="flex justify-between">
                      <span className="text-slate-600">{method}</span>
                      <span className="font-medium text-slate-900">{formatRupiah(amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-700">Pendapatan per Kanal</h3>
              {channelEntries.length === 0 ? (
                <p className="mt-2 text-sm text-slate-400">Belum ada pendapatan.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {channelEntries.map(([channel, amount]) => (
                    <li key={channel} className="flex justify-between">
                      <span className="text-slate-600">{channel}</span>
                      <span className="font-medium text-slate-900">{formatRupiah(amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-700">Menu Terlaris</h3>
            {report.topItems.length === 0 ? (
              <p className="mt-2 text-sm text-slate-400">Belum ada item terjual.</p>
            ) : (
              <table className="mt-3 w-full text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="pb-2">Nama Menu</th>
                    <th className="pb-2 text-right">Terjual</th>
                    <th className="pb-2 text-right">Pendapatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.topItems.map((item) => (
                    <tr key={item.name}>
                      <td className="py-2 text-slate-800">{item.name}</td>
                      <td className="py-2 text-right text-slate-700">{item.quantitySold}</td>
                      <td className="py-2 text-right font-medium text-slate-900">
                        {formatRupiah(item.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}

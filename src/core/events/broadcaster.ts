export interface OrderUpdatedEvent {
  orderId: number;
  code: string;
  status: string;
}

type OrderUpdatedListener = (event: OrderUpdatedEvent) => void;

const listeners = new Set<OrderUpdatedListener>();

/**
 * Mendaftarkan listener SSE untuk event perubahan pesanan.
 * Mengembalikan fungsi untuk berhenti berlangganan.
 */
export function onOrderUpdated(listener: OrderUpdatedListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Mengirim event perubahan pesanan ke seluruh klien SSE yang terhubung.
 */
export function emitOrderUpdated(event: OrderUpdatedEvent): void {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch (error) {
      console.error("[sse] Gagal mengirim event ke listener:", error);
    }
  }
}

const LABEL: Record<string, [string, string]> = {
  pending_payment: ["Pending payment", "bg-amber-100 text-amber-800"],
  payment_failed: ["Payment failed", "bg-red-100 text-red-700"],
  paid: ["Paid", "bg-blue-100 text-blue-700"],
  queued: ["Queued for printing", "bg-blue-100 text-blue-700"],
  sent_to_agent: ["Sent to shop printer", "bg-indigo-100 text-indigo-700"],
  printing: ["Printing", "bg-indigo-100 text-indigo-700"],
  ready_for_collection: ["Ready for collection", "bg-green-100 text-green-700"],
  collected: ["Collected", "bg-slate-200 text-slate-700"],
  print_failed: ["Print failed", "bg-red-100 text-red-700"],
  cancelled: ["Cancelled", "bg-slate-200 text-slate-700"],
  refund_initiated: ["Refund initiated", "bg-amber-100 text-amber-800"],
  refunded: ["Refunded", "bg-slate-200 text-slate-700"],
};
export const statusLabel = (s: string) => LABEL[s]?.[0] ?? s;
export function StatusBadge({ status }: { status: string }) {
  const [t, c] = LABEL[status] ?? [status, "bg-slate-100"];
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${c}`}>{t}</span>;
}

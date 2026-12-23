const META: Record<string, { label: string; badge: string; dot: string }> = {
  pending_payment: {
    label: "Pending payment",
    badge: "bg-amber-50 text-amber-700 ring-amber-200/80",
    dot: "bg-amber-500",
  },
  payment_failed: {
    label: "Payment failed",
    badge: "bg-red-50 text-red-700 ring-red-200/80",
    dot: "bg-red-500",
  },
  paid: {
    label: "Paid",
    badge: "bg-sky-50 text-sky-700 ring-sky-200/80",
    dot: "bg-sky-500",
  },
  queued: {
    label: "Queued",
    badge: "bg-sky-50 text-sky-700 ring-sky-200/80",
    dot: "bg-sky-500",
  },
  sent_to_agent: {
    label: "Sending to printer",
    badge: "bg-indigo-50 text-indigo-700 ring-indigo-200/80",
    dot: "bg-indigo-500",
  },
  printing: {
    label: "Printing",
    badge: "bg-indigo-50 text-indigo-700 ring-indigo-200/80",
    dot: "bg-indigo-500 animate-pulse",
  },
  ready_for_collection: {
    label: "Ready for pickup",
    badge: "bg-emerald-50 text-emerald-700 ring-emerald-200/80",
    dot: "bg-emerald-500",
  },
  collected: {
    label: "Collected",
    badge: "bg-slate-100 text-slate-600 ring-slate-200/80",
    dot: "bg-slate-400",
  },
  print_failed: {
    label: "Print failed",
    badge: "bg-red-50 text-red-700 ring-red-200/80",
    dot: "bg-red-500",
  },
  cancelled: {
    label: "Cancelled",
    badge: "bg-slate-100 text-slate-600 ring-slate-200/80",
    dot: "bg-slate-400",
  },
  refund_initiated: {
    label: "Refunding",
    badge: "bg-amber-50 text-amber-700 ring-amber-200/80",
    dot: "bg-amber-500",
  },
  refunded: {
    label: "Refunded",
    badge: "bg-slate-100 text-slate-600 ring-slate-200/80",
    dot: "bg-slate-400",
  },
};

export const statusLabel = (s: string) => META[s]?.label ?? s;

export function StatusBadge({ status }: { status: string }) {
  const m = META[status] ?? {
    label: status,
    badge: "bg-slate-100 text-slate-700 ring-slate-200/80",
    dot: "bg-slate-400",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${m.badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />
      {m.label}
    </span>
  );
}

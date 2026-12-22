"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { StatusBadge, statusLabel } from "@/components/status-badge";

export function OrderLive({ orderId, initialStatus, initialEvents, pin }: { orderId: string; initialStatus: string; initialEvents: { status: string; created_at: string }[]; pin: string }) {
  const [status, setStatus] = useState(initialStatus);
  const [events, setEvents] = useState(initialEvents);

  useEffect(() => {
    const sb = createClient();
    const refresh = async () => {
      const { data: o } = await sb.from("orders").select("status").eq("id", orderId).single();
      if (o) setStatus(o.status);
      const { data: e } = await sb.from("order_events").select("status,created_at").eq("order_id", orderId).order("created_at");
      if (e) setEvents(e);
    };
    const ch = sb.channel(`order-${orderId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders", filter: `id=eq.${orderId}` }, refresh)
      .subscribe();
    // Fallback poll while payment/printing is in progress (covers webhook delay & dropped sockets).
    const t = setInterval(refresh, 8000);
    return () => { clearInterval(t); sb.removeChannel(ch); };
  }, [orderId]);

  const showPin = ["ready_for_collection", "printing", "queued", "sent_to_agent", "paid"].includes(status);
  return (
    <div className="card mt-4">
      <div className="flex items-center justify-between"><h2 className="font-semibold">Status</h2><StatusBadge status={status} /></div>
      {status === "pending_payment" && <p className="mt-2 text-sm text-slate-600">Waiting for payment confirmation. This can take a few seconds.</p>}
      {status === "print_failed" && <p className="mt-2 text-sm text-red-600">There was a printing problem. The shop has been notified and will retry — or contact them for a refund.</p>}
      {status === "ready_for_collection" && <p className="mt-2 text-sm text-green-700">Your printout is ready. Show your PIN at the shop.</p>}
      {showPin && <p className="mt-3 text-sm">Collection PIN: <span className="rounded bg-slate-100 px-2 py-1 font-mono text-lg font-bold tracking-widest">{pin}</span></p>}
      <ol className="mt-4 space-y-1 border-l-2 border-slate-200 pl-4 text-sm">
        {events.map((e, i) => <li key={i}><span className="font-medium">{statusLabel(e.status)}</span> <span className="text-slate-500">{new Date(e.created_at).toLocaleTimeString()}</span></li>)}
      </ol>
    </div>
  );
}

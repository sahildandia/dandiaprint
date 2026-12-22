"use client";
import { useEffect, useState } from "react";
import { FlaskConical } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { StatusBadge, statusLabel } from "@/components/status-badge";

export function OrderLive({
  orderId,
  initialStatus,
  initialEvents,
  pin,
  isTestOrder,
  testPaymentsAllowed,
}: {
  orderId: string;
  initialStatus: string;
  initialEvents: { status: string; created_at: string }[];
  pin: string;
  isTestOrder: boolean;
  testPaymentsAllowed: boolean;
}) {
  const [status, setStatus] = useState(initialStatus);
  const [events, setEvents] = useState(initialEvents);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    const sb = createClient();
    const refresh = async () => {
      const { data: o } = await sb.from("orders").select("status").eq("id", orderId).single();
      if (o) setStatus(o.status);
      const { data: e } = await sb.from("order_events").select("status,created_at").eq("order_id", orderId).order("created_at");
      if (e) setEvents(e);
    };
    const ch = sb
      .channel(`order-${orderId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders", filter: `id=eq.${orderId}` }, refresh)
      .subscribe();
    const t = setInterval(refresh, 8000);
    return () => {
      clearInterval(t);
      sb.removeChannel(ch);
    };
  }, [orderId]);

  async function retryTestPayment(outcome: "success" | "failed") {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/payments/test-complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderId, outcome, method: "test_upi" }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Retry failed");
      const sb = createClient();
      const { data: o } = await sb.from("orders").select("status").eq("id", orderId).single();
      if (o) setStatus(o.status);
      const { data: e } = await sb.from("order_events").select("status,created_at").eq("order_id", orderId).order("created_at");
      if (e) setEvents(e);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  }

  const showPin = ["ready_for_collection", "printing", "queued", "sent_to_agent", "paid"].includes(status);
  const canRetryTest = isTestOrder && testPaymentsAllowed && ["pending_payment", "payment_failed"].includes(status);

  return (
    <div className="card mt-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Status</h2>
        <StatusBadge status={status} />
      </div>
      {status === "pending_payment" && <p className="mt-2 text-sm text-slate-600">Waiting for payment confirmation. This can take a few seconds.</p>}
      {status === "payment_failed" && <p className="mt-2 text-sm text-red-600">Your payment did not go through. Please retry below.</p>}
      {status === "print_failed" && <p className="mt-2 text-sm text-red-600">There was a printing problem. The shop has been notified and will retry — or contact them for a refund.</p>}
      {status === "ready_for_collection" && <p className="mt-2 text-sm text-green-700">Your printout is ready. Show your PIN at the shop.</p>}

      {canRetryTest && (
        <div className="mt-3 flex flex-wrap gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <button type="button" className="btn !py-1.5" disabled={busy} onClick={() => retryTestPayment("success")}>
            <FlaskConical className="h-4 w-4" />
            {busy ? "Processing…" : "Retry Test Payment (Success)"}
          </button>
          <button type="button" className="btn-ghost !py-1.5" disabled={busy} onClick={() => retryTestPayment("failed")}>
            Simulate Failure Again
          </button>
        </div>
      )}
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}

      {showPin && (
        <p className="mt-3 text-sm">
          Collection PIN:{" "}
          <span className="rounded bg-slate-100 px-2 py-1 font-mono text-lg font-bold tracking-widest">{pin}</span>
        </p>
      )}
      <ol className="mt-4 space-y-1 border-l-2 border-slate-200 pl-4 text-sm">
        {events.map((e, i) => (
          <li key={i}>
            <span className="font-medium">{statusLabel(e.status)}</span>{" "}
            <span className="text-slate-500">{new Date(e.created_at).toLocaleTimeString()}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

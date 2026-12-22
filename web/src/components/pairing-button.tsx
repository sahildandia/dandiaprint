"use client";
import { useState } from "react";
import { generatePairingCode } from "@/app/shop-admin/actions";

export function PairingButton() {
  const [code, setCode] = useState(""); const [err, setErr] = useState("");
  return (
    <div>
      <p className="text-sm text-slate-600">Install the SahilPrint Print Agent on the shop PC, then enter this one-time code (valid 15 minutes).</p>
      <button className="btn mt-3" onClick={async () => { const r = await generatePairingCode(); setCode(r.code ?? ""); setErr(r.error ?? ""); }}>Generate pairing code</button>
      {code && <p className="mt-3 font-mono text-3xl font-bold tracking-widest">{code}</p>}
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
    </div>
  );
}

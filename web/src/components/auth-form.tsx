"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const DEMO_ACCOUNTS = [
  { label: "Customer", email: "customer@sahilprint.test", sub: "Upload & order" },
  { label: "Shop: ABC Xerox", email: "shop@sahilprint.test", sub: "Mumbai shopkeeper" },
  { label: "Shop: City Prints", email: "shop2@sahilprint.test", sub: "Pune shopkeeper" },
  { label: "Admin", email: "admin@sahilprint.test", sub: "Platform admin" },
];

export default function AuthPage(props: { mode: "login" | "register" }) {
  return (
    <Suspense>
      <Form {...props} />
    </Suspense>
  );
}

function Form({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const q = useSearchParams();
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const defaultRole = q.get("role") === "shopkeeper" ? "shopkeeper" : "customer";

  async function signIn(email: string, password: string) {
    setErr("");
    setMsg("");
    setBusy(true);
    const sb = createClient();
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      setErr(error.message);
    } else {
      const {
        data: { user },
      } = await sb.auth.getUser();
      const { data: p } = await sb.from("profiles").select("role").eq("id", user!.id).single();
      const home = { customer: "/customer", shopkeeper: "/shop-admin", admin: "/admin" }[p?.role as string] ?? "/";
      router.push(q.get("next") || home);
      router.refresh();
    }
    setBusy(false);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email"));
    const password = String(f.get("password"));
    if (mode === "register") {
      setErr("");
      setMsg("");
      setBusy(true);
      const role = String(f.get("role") ?? "customer");
      const name = String(f.get("name") ?? "");
      try {
        const r = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name, email, password, role }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
          setErr(d.error ?? "Could not create account.");
        } else {
          const sb = createClient();
          const { error } = await sb.auth.signInWithPassword({ email, password });
          if (error) {
            setMsg("Account created! Please log in.");
          } else {
            router.push(role === "shopkeeper" ? "/shop-admin" : "/customer");
            router.refresh();
          }
        }
      } catch {
        setErr("Network error while creating account.");
      }
      setBusy(false);
    } else {
      await signIn(email, password);
    }
  }

  return (
    <div className="mx-auto max-w-sm px-4 py-14">
      <h1 className="text-2xl font-bold">{mode === "login" ? "Welcome back" : "Create your account"}</h1>
      <form onSubmit={submit} className="card mt-6 space-y-4">
        {mode === "register" && (
          <>
            <div>
              <label className="label" htmlFor="name">Full name</label>
              <input id="name" name="name" required className="input" />
            </div>
            <div>
              <label className="label" htmlFor="role">I am a</label>
              <select id="role" name="role" defaultValue={defaultRole} className="input">
                <option value="customer">Customer</option>
                <option value="shopkeeper">Shopkeeper</option>
              </select>
            </div>
          </>
        )}
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required className="input" />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" name="password" type="password" required minLength={8} className="input" />
        </div>
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        {msg && <p className="text-sm text-green-700">{msg}</p>}
        <button className="btn w-full" disabled={busy}>
          {busy ? "Please wait…" : mode === "login" ? "Log in" : "Sign up"}
        </button>
      </form>

      {mode === "login" && (
        <div className="card mt-4 border-amber-200 bg-amber-50/60">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
            <FlaskConical className="h-3.5 w-3.5" /> 1-Click Demo Login (Testing)
          </p>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                disabled={busy}
                onClick={() => signIn(a.email, "TestPassword123!")}
                className="rounded-xl border border-amber-200 bg-white px-2.5 py-2 text-left text-xs transition hover:border-indigo-300 hover:bg-indigo-50 disabled:opacity-50"
              >
                <span className="block font-semibold text-slate-900">{a.label}</span>
                <span className="block text-[11px] text-slate-500">{a.sub}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="mt-4 text-center text-sm text-slate-600">
        {mode === "login" ? (
          <>New here? <Link className="text-indigo-600" href="/register">Sign up</Link></>
        ) : (
          <>Have an account? <Link className="text-indigo-600" href="/login">Log in</Link></>
        )}
      </p>
    </div>
  );
}

"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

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
      const name = String(f.get("name") ?? "");
      try {
        const r = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name, email, password, role: "shopkeeper" }),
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
            router.push("/shop-admin");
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
    <div className="mx-auto max-w-sm px-4 py-12">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">
        {mode === "login" ? "Shopkeeper Login" : "Register your Print Shop"}
      </h1>
      <p className="mt-1 text-sm text-slate-500">
        {mode === "login"
          ? "Sign in to manage your print shop and orders."
          : "Create a shopkeeper account (one-time ₹149 shop registration fee applies to list your shop)."}
      </p>

      <form onSubmit={submit} className="card mt-6 space-y-4">
        {mode === "register" && (
          <div>
            <label className="label" htmlFor="name">Your full name</label>
            <input id="name" name="name" required className="input" />
          </div>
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
        {msg && <p className="text-sm text-emerald-700">{msg}</p>}
        <button className="btn w-full" disabled={busy}>
          {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create shop account"}
        </button>
      </form>

      <p className="mt-4 text-center text-sm text-slate-600">
        {mode === "login" ? (
          <>Own a print shop? <Link className="font-medium text-indigo-600 hover:underline" href="/register">Register shop</Link></>
        ) : (
          <>Already registered? <Link className="font-medium text-indigo-600 hover:underline" href="/login">Log in</Link></>
        )}
      </p>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-center text-xs text-slate-600">
        Want to print a document? <b>No account needed</b> —{" "}
        <Link href="/shops" className="font-medium text-indigo-600 hover:underline">
          Find a shop
        </Link>
        .
      </div>
    </div>
  );
}

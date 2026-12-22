"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function AuthPage(props: { mode: "login" | "register" }) {
  return <Suspense><Form {...props} /></Suspense>;
}

function Form({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const q = useSearchParams();
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const defaultRole = q.get("role") === "shopkeeper" ? "shopkeeper" : "customer";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr(""); setMsg(""); setBusy(true);
    const f = new FormData(e.currentTarget);
    const sb = createClient();
    const email = String(f.get("email")), password = String(f.get("password"));
    if (mode === "register") {
      const { data, error } = await sb.auth.signUp({
        email, password,
        options: { data: { full_name: f.get("name"), role: f.get("role") } },
      });
      if (error) setErr(error.message);
      else if (!data.session) setMsg("Check your email to confirm your account, then log in.");
      else { router.push(f.get("role") === "shopkeeper" ? "/shop-admin" : "/customer"); router.refresh(); }
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) setErr(error.message);
      else {
        const { data: { user } } = await sb.auth.getUser();
        const { data: p } = await sb.from("profiles").select("role").eq("id", user!.id).single();
        const home = { customer: "/customer", shopkeeper: "/shop-admin", admin: "/admin" }[p?.role as string] ?? "/";
        router.push(q.get("next") || home); router.refresh();
      }
    }
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-sm px-4 py-14">
      <h1 className="text-2xl font-bold">{mode === "login" ? "Welcome back" : "Create your account"}</h1>
      <form onSubmit={submit} className="card mt-6 space-y-4">
        {mode === "register" && (
          <>
            <div><label className="label" htmlFor="name">Full name</label><input id="name" name="name" required className="input" /></div>
            <div>
              <label className="label" htmlFor="role">I am a</label>
              <select id="role" name="role" defaultValue={defaultRole} className="input">
                <option value="customer">Customer</option>
                <option value="shopkeeper">Shopkeeper</option>
              </select>
            </div>
          </>
        )}
        <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" required className="input" /></div>
        <div><label className="label" htmlFor="password">Password</label><input id="password" name="password" type="password" required minLength={8} className="input" /></div>
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        {msg && <p className="text-sm text-green-700">{msg}</p>}
        <button className="btn w-full" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Log in" : "Sign up"}</button>
      </form>
      <p className="mt-4 text-center text-sm text-slate-600">
        {mode === "login" ? <>New here? <Link className="text-indigo-600" href="/register">Sign up</Link></> : <>Have an account? <Link className="text-indigo-600" href="/login">Log in</Link></>}
      </p>
    </div>
  );
}

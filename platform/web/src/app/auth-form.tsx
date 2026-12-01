"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email"));
    const password = String(f.get("password"));
    const res =
      mode === "sign-up"
        ? await authClient.signUp.email({ email, password, name: String(f.get("name")) })
        : await authClient.signIn.email({ email, password });
    if (res.error) {
      setError(res.error.message ?? "That did not work. Try again.");
      setBusy(false);
      return;
    }
    router.push("/app");
    router.refresh();
  }

  return (
    <main className="wrap narrow">
      <h1>{mode === "sign-up" ? "Create your account" : "Sign in"}</h1>
      <form className="card" onSubmit={submit}>
        {mode === "sign-up" && (<label>Your name<input name="name" required autoComplete="name" /></label>)}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password<input name="password" type="password" required minLength={10} autoComplete={mode === "sign-up" ? "new-password" : "current-password"} /></label>
        {error && <p className="err" role="alert">{error}</p>}
        <button className="btn" disabled={busy}>{mode === "sign-up" ? "Create account" : "Sign in"}</button>
      </form>
      <p className="sub">
        {mode === "sign-up" ? <>Have an account? <Link href="/sign-in">Sign in</Link></> : <>New here? <Link href="/sign-up">Create an account</Link></>}
      </p>
    </main>
  );
}

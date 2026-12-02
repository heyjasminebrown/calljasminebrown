"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BrandWordmark } from "@/components/brand/BrandWordmark";
import { Button, Input, Label } from "@/components/ui";
import { safeInternalPath } from "@/lib/auth/safe-path";

function LoginForm() {
  const searchParams = useSearchParams();
  const authError = searchParams.get("error") === "auth";
  const next = safeInternalPath(searchParams.get("next"));
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  // The emailed 6-digit code: works in any browser or in the home-screen
  // app (on iPhone a tapped link opens Safari, not the home-screen app).
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [codeError, setCodeError] = useState("");

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    const token = code.replace(/\D/g, "");
    if (token.length < 6) return;
    setVerifying(true);
    setCodeError("");
    const supabase = createClient();
    const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    if (error) {
      setVerifying(false);
      setCodeError(/expired|invalid/i.test(error.message) ? "That code is wrong or expired. Check the newest email, or resend." : error.message);
      return;
    }
    window.location.assign(next);
  }

  async function sendLink(keepSent = false) {
    if (!keepSent) setStatus("sending");
    setErrorMessage("");

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}`,
      },
    });

    if (error) {
      setStatus("error");
      setErrorMessage(error.message);
      return;
    }
    setStatus("sent");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await sendLink();
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#ebeaeb] px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <BrandWordmark size="lg" className="inline-block" />
          <p className="mt-1 text-sm text-neutral-500">We&apos;ll email you a sign-in link and code — no password. They expire in about an hour.</p>
        </div>

        {authError && status !== "sent" && (
          <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            That sign-in link expired or isn&apos;t valid. Request a new one below.
          </p>
        )}

        {status === "sent" ? (
          <div className="rounded-2xl border border-[#ddd7da] bg-[#fcfbfb] p-6 text-center shadow-card">
            <p className="text-sm text-neutral-700">
              Check <span className="font-medium">{email}</span>. Type the code from the email here, or tap the link in it.
            </p>
            <form onSubmit={verifyCode} className="mt-4 text-left">
              <Label htmlFor="code">Sign-in code</Label>
              <Input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                maxLength={10}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="text-center text-lg tracking-[0.3em]"
              />
              {codeError && <p className="mt-2 text-sm text-red-600">{codeError}</p>}
              <Button type="submit" className="mt-3 w-full" disabled={verifying || code.replace(/\D/g, "").length < 6}>
                {verifying ? "Signing in…" : "Sign in"}
              </Button>
            </form>
            <p className="mt-4 text-sm text-neutral-500">Nothing there? Look in spam or promotions, then resend.</p>
            <div className="mt-3 flex flex-col gap-2">
              <Button variant="secondary" onClick={() => void sendLink(true)}>Resend email</Button>
              <Button variant="ghost" onClick={() => setStatus("idle")}>
                Use a different email
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="rounded-2xl border border-[#ddd7da] bg-[#fcfbfb] p-6 shadow-card">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            {status === "error" && (
              <p className="mt-2 text-sm text-red-600">{errorMessage}</p>
            )}
            <Button type="submit" className="mt-4 w-full" disabled={status === "sending"}>
              {status === "sending" ? "Sending…" : "Email me a sign-in code"}
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-[#ebeaeb] px-4">
          <p className="text-sm text-neutral-500">Loading…</p>
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

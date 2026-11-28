"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLoginMutation, useRegisterMutation, useMutateMutation, useGetMeQuery } from "@/services/api";
import { Alert, Button, Checkbox, Input, useToast } from "@/components/ui";

function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48, maxWidth: 560 }}>
      <h1>{title}</h1>
      {children}
    </div>
  );
}

export function LoginPage() {
  const router = useRouter();
  const toast = useToast();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [login, state] = useLoginMutation();
  const [error, setError] = useState<string | null>(null);
  return (
    <AuthShell title="Sign in">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            const res = await login({ email: identifier, password }).unwrap();
            if ((res as { data?: { mfaRequired?: boolean } }).data?.mfaRequired) {
              router.push("/mfa");
              return;
            }
            toast("Signed in", "success");
            router.push("/account");
          } catch (err) {
            // Staff login returns 403 MFA_REQUIRED (with an MFA-pending session) — that is
            // not a wrong password: send the user to the MFA challenge page.
            const code = (err as { data?: { error?: { code?: string } } })?.data?.error?.code;
            if (code === "MFA_REQUIRED") {
              router.push("/mfa");
              return;
            }
            setError(
              // express-rate-limit answers 429 as plain text, not the JSON error
              // shape — without this, a rate limit showed as "incorrect password"
              // (fixed 2026-11-28, manual crawl).
              (err as { status?: number })?.status === 429
                ? "Too many attempts — please wait a few minutes and try again."
                : ((err as { data?: { error?: { message?: string } } })?.data?.error?.message ??
                    "Email or password is incorrect. Please try again."),
            );
          }
        }}
        noValidate
      >
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Input label="Email" required value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" />
        <Input label="Password" required type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        <Button type="submit" size="lg" disabled={state.isLoading} style={{ width: "100%" }}>
          {state.isLoading ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <p style={{ marginTop: 16 }}>
        <Link href="/forgot-password">Forgot password?</Link> ·{" "}
        <Link href="/register">Create an account</Link>
      </p>
      <p style={{ fontSize: 13, color: "var(--secondary)" }}>
        Staff sign in here too — MFA is required for staff accounts.
      </p>
    </AuthShell>
  );
}

export function RegisterPage() {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [register, state] = useRegisterMutation();
  const [error, setError] = useState<string | null>(null);
  return (
    <AuthShell title="Create an account">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (!consent) {
            setError("Please accept the terms and privacy policy to create an account.");
            return;
          }
          try {
            await register({ fullName: name, email, phone, password }).unwrap();
            toast("Account created — please verify your email", "success");
            router.push("/verify-email");
          } catch (err) {
            setError(
              // See the login form: a 429 is plain text, not the JSON error shape.
              (err as { status?: number })?.status === 429
                ? "Too many attempts — please wait a few minutes and try again."
                : ((err as { data?: { error?: { message?: string } } })?.data?.error?.message ??
                    "Registration failed. The email or phone may already be in use."),
            );
          }
        }}
        noValidate
      >
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Input label="Full name" required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        <Input label="Email" required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        <Input label="Mobile (+880)" required value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="+8801XXXXXXXXX" />
        <Input label="Password" required type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" help="At least 8 characters." />
        <Checkbox label="I accept the terms of sale and privacy policy." checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <Button type="submit" size="lg" disabled={state.isLoading} style={{ width: "100%" }}>
          {state.isLoading ? "Creating account…" : "Create account"}
        </Button>
      </form>
      <p style={{ marginTop: 16 }}>
        Already have an account? <Link href="/login">Sign in</Link>
      </p>
    </AuthShell>
  );
}

export function VerifyEmailPage() {
  const router = useRouter();
  const toast = useToast();
  const [token, setToken] = useState("");
  const [mutate, state] = useMutateMutation();
  const [error, setError] = useState<string | null>(null);
  return (
    <AuthShell title="Verify your email">
      <p>Enter the verification code sent to your email, or follow the link in the email.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            await mutate({ path: "/auth/verify-email", method: "POST", body: { token } }).unwrap();
            toast("Email verified", "success");
            router.push("/account");
          } catch {
            setError("That code is invalid or has expired. Request a new one below.");
          }
        }}
      >
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Input label="Verification code" required value={token} onChange={(e) => setToken(e.target.value)} inputMode="numeric" />
        <Button type="submit" disabled={state.isLoading}>Verify email</Button>{" "}
        <Button
          type="button"
          variant="secondary"
          onClick={async () => {
            try {
              await mutate({ path: "/auth/resend-verification", method: "POST", body: {} }).unwrap();
              toast("A new verification email was sent if the address is registered", "success");
            } catch {
              toast("Could not resend the verification email", "error");
            }
          }}
        >
          Resend code
        </Button>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [mutate, state] = useMutateMutation();
  const [sent, setSent] = useState(false);
  return (
    <AuthShell title="Forgot password">
      {sent ? (
        <Alert tone="success">
          If an account exists for that email, a password-reset link has been
          sent. The link expires after a short time and can be used once.
        </Alert>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await mutate({ path: "/auth/forgot-password", method: "POST", body: { email } }).unwrap().catch(() => undefined);
            setSent(true);
          }}
        >
          <p>Enter the email address for your account. The response is the same whether or not the account exists.</p>
          <Input label="Email" required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <Button type="submit" disabled={state.isLoading}>Send reset link</Button>
        </form>
      )}
      <p style={{ marginTop: 16 }}><Link href="/login">Back to sign in</Link></p>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const router = useRouter();
  const toast = useToast();
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [mutate, state] = useMutateMutation();
  const [error, setError] = useState<string | null>(null);
  return (
    <AuthShell title="Reset password">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            await mutate({ path: "/auth/reset-password", method: "POST", body: { token, password } }).unwrap();
            toast("Password reset — please sign in", "success");
            router.push("/login");
          } catch {
            setError("The reset link is invalid or has expired. Request a new one.");
          }
        }}
      >
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Input label="Reset code / token" required value={token} onChange={(e) => setToken(e.target.value)} />
        <Input label="New password" required type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        <Button type="submit" disabled={state.isLoading}>Reset password</Button>
      </form>
    </AuthShell>
  );
}

export function MfaPage() {
  const router = useRouter();
  const toast = useToast();
  const [code, setCode] = useState("");
  const [mutate, state] = useMutateMutation();
  const [error, setError] = useState<string | null>(null);
  return (
    <AuthShell title="Two-factor authentication">
      <p>Enter the 6-digit code from your authenticator app, or a recovery code.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            await mutate({ path: "/auth/mfa/challenge", method: "POST", body: { code } }).unwrap();
            toast("Verified", "success");
            router.push("/account");
          } catch {
            setError("That code is incorrect or has expired.");
          }
        }}
      >
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Input label="Authentication code" required value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" />
        <Button type="submit" disabled={state.isLoading}>Verify</Button>
      </form>
      <p style={{ marginTop: 16 }}>
        Lost your authenticator? <Link href="/auth/recovery">Use a recovery code</Link>
      </p>
      <p style={{ marginTop: 8, fontSize: 13, color: "var(--secondary)" }}>
        Haven&apos;t enrolled an authenticator yet?{" "}
        <Link href="/account/security">Enrol an authenticator app</Link> first, then return here with a code.
      </p>
    </AuthShell>
  );
}

export function RecoveryPage() {
  const router = useRouter();
  const toast = useToast();
  const [code, setCode] = useState("");
  const [mutate, state] = useMutateMutation();
  const [error, setError] = useState<string | null>(null);
  return (
    <AuthShell title="Account recovery">
      <p>Enter one of your saved recovery codes. Each code can be used once.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            await mutate({ path: "/auth/recovery", method: "POST", body: { code } }).unwrap();
            toast("Recovered — please sign in and re-enrol MFA", "success");
            router.push("/login");
          } catch {
            setError("That recovery code is invalid or already used.");
          }
        }}
      >
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Input label="Recovery code" required value={code} onChange={(e) => setCode(e.target.value)} />
        <Button type="submit" disabled={state.isLoading}>Recover account</Button>
      </form>
    </AuthShell>
  );
}

export function MeGate({ children }: { children: React.ReactNode }) {
  const { data, isLoading, isError } = useGetMeQuery();
  const me = (data as { data?: { email?: string } } | undefined)?.data;
  if (isLoading) return <p className="container" style={{ paddingTop: 24 }}>Checking your session…</p>;
  if (isError || !me)
    return (
      <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
        <Alert tone="warning">
          You need to be signed in to view this page.{" "}
          <Link href="/login">Sign in</Link>
        </Alert>
      </div>
    );
  return <>{children}</>;
}

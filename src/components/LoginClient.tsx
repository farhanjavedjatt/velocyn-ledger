"use client";

import { useState } from "react";
import { Btn, Field, inputCls } from "@/components/ui";

type Mode = "login" | "claim";

// setupFor: the admin's display name while the ledger is unclaimed
// (first run), otherwise null and the normal sign-in shows.
export default function LoginClient({ setupFor }: { setupFor: string | null }) {
  const [mode, setMode] = useState<Mode>("login");

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="text-center">
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.3em] text-coral">
            Velocyn Solutions
          </p>
          <h1 className="mt-1 text-4xl font-black uppercase tracking-tight text-navy">
            Agency Ledger
          </h1>
          <p className="mt-3 inline-block">
            <span className="stamp stamp-pending">Members only</span>
          </p>
        </div>

        <div className="mt-8 border-2 border-navy bg-white/30 shadow-[6px_6px_0_0_rgba(27,45,94,0.35)]">
          {setupFor ? (
            <SetupForm name={setupFor} />
          ) : (
            <>
              <div className="flex border-b-2 border-navy">
                <ModeTab active={mode === "login"} onClick={() => setMode("login")}>
                  Sign in
                </ModeTab>
                <ModeTab active={mode === "claim"} onClick={() => setMode("claim")}>
                  Have an invite?
                </ModeTab>
              </div>
              <div className="px-5 py-5">
                {mode === "login" ? <LoginForm /> : <ClaimForm />}
              </div>
            </>
          )}
        </div>

        <p className="mt-6 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-ink/40">
          Velocyn Solutions internal ledger
        </p>
      </div>
    </div>
  );
}

function ModeTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 cursor-pointer px-3 py-2.5 text-xs font-extrabold uppercase tracking-[0.12em] transition-colors ${
        active ? "bg-navy text-paper" : "text-navy/60 hover:text-navy"
      }`}
    >
      {children}
    </button>
  );
}

async function post(path: string, body: unknown): Promise<string | null> {
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return null;
    const data = await res.json().catch(() => null);
    return data?.error || "That did not work. Try again.";
  } catch {
    return "Network problem. Try again.";
  }
}

function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p className="border-2 border-coral bg-coral/10 px-3 py-2 font-mono text-xs text-ink">{error}</p>
  );
}

function LoginForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    const err = await post("/api/auth/login", { username, password });
    if (err) {
      setError(err);
      setBusy(false);
    } else {
      window.location.href = "/";
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && username.trim() && password) submit();
      }}
    >
      <ErrorNote error={error} />
      <Field label="Username">
        <input
          className={inputCls}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          autoFocus
        />
      </Field>
      <Field label="Password">
        <input
          className={inputCls}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
      </Field>
      <Btn type="submit" className="w-full" disabled={busy || username.trim() === "" || password === ""}>
        {busy ? "Opening the books" : "Open the books"}
      </Btn>
      <p className="font-mono text-[10px] leading-relaxed text-ink/45">
        No account yet? Ask the admin for an invite code, then use the invite tab.
      </p>
    </form>
  );
}

function ClaimForm() {
  const [code, setCode] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    const err = await post("/api/auth/claim", { code, username, password });
    if (err) {
      setError(err);
      setBusy(false);
    } else {
      window.location.href = "/";
    }
  }

  const ready = code.trim() !== "" && username.trim() !== "" && password !== "" && confirm !== "";

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && ready) submit();
      }}
    >
      <ErrorNote error={error} />
      <Field label="Invite code" hint="From the admin, looks like ABCD-EFGH.">
        <input
          className={inputCls}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="ABCD-EFGH"
          autoFocus
        />
      </Field>
      <Field label="Pick a username" hint="3-24 characters: letters, numbers, dots, dashes.">
        <input
          className={inputCls}
          value={username}
          onChange={(e) => setUsername(e.target.value.toLowerCase())}
          autoComplete="username"
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Password">
          <input
            className={inputCls}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
        </Field>
        <Field label="Repeat it">
          <input
            className={inputCls}
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
          />
        </Field>
      </div>
      <Btn type="submit" className="w-full" disabled={busy || !ready}>
        {busy ? "Claiming" : "Claim my account"}
      </Btn>
    </form>
  );
}

function SetupForm({ name }: { name: string }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    const err = await post("/api/auth/setup", { username, password });
    if (err) {
      setError(err);
      setBusy(false);
    } else {
      window.location.href = "/";
    }
  }

  const ready = username.trim() !== "" && password !== "" && confirm !== "";

  return (
    <div className="px-5 py-5">
      <h2 className="text-sm font-extrabold uppercase tracking-[0.12em] text-navy">First run</h2>
      <p className="mt-2 font-mono text-[11px] leading-relaxed text-ink/60">
        The ledger has no accounts yet. Set up the admin account for{" "}
        <span className="font-bold text-navy">{name}</span> to lock the books. Everyone else joins
        with invite codes afterwards.
      </p>
      <form
        className="mt-4 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && ready) submit();
        }}
      >
        <ErrorNote error={error} />
        <Field label="Pick a username" hint="3-24 characters: letters, numbers, dots, dashes.">
          <input
            className={inputCls}
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase())}
            autoComplete="username"
            autoFocus
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Password" hint="At least 8 characters.">
            <input
              className={inputCls}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <Field label="Repeat it">
            <input
              className={inputCls}
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
        </div>
        <Btn type="submit" className="w-full" disabled={busy || !ready}>
          {busy ? "Setting up" : "Claim admin & open the books"}
        </Btn>
      </form>
    </div>
  );
}

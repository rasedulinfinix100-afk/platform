"use client";

import "./page.css";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { SiteShell } from "@/components/SiteShell";
import { PremiumIcon } from "@/components/PremiumIcon";

const SUPABASE_URL = "https://vdmvgafybznsdyfartfo.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";
const ENDPOINT = SUPABASE_URL + "/functions/v1/forgot-password";

type Step = 1 | 2 | 3;

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<Step>(1);
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [stepOneToken, setStepOneToken] = useState("");
  const [stepTwoToken, setStepTwoToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function request(action: string, extra: Record<string, string> = {}) {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: "Bearer " + SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify({ action, fullName, mobile, email, customerId, ...extra }),
      cache: "no-store",
    });
    const result = await response.json().catch(() => ({ error: "Unexpected server response. Please try again." }));
    if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Request could not be completed.");
    return result;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage("");
    try {
      if (step === 1) {
        const result = await request("verify_step_one");
        if (!result.valid || typeof result.stepOneToken !== "string") throw new Error("Information could not be verified.");
        setStepOneToken(result.stepOneToken);
        setStep(2);
        setMessage("First verification completed.");
      } else if (step === 2) {
        const result = await request("verify_step_two", { stepOneToken });
        if (!result.valid || typeof result.stepTwoToken !== "string") throw new Error("Information could not be verified.");
        setStepTwoToken(result.stepTwoToken);
        setStep(3);
        setMessage("All account details verified. Set your new password.");
      } else {
        const result = await request("reset_password", { stepTwoToken, newPassword, confirmPassword });
        setSuccess(true);
        setMessage(result.message || "Password updated successfully. You can now log in.");
        setNewPassword("");
        setConfirmPassword("");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Password reset failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SiteShell>
      <section className="forgot-wrap">
        <header className="forgot-heading">
          <span className="forgot-eyebrow">LOTTO • ACCOUNT RECOVERY</span>
          <h1>Forgot password?</h1>
          <p>Verify your registered account details and create a new password.</p>
        </header>

        <div className="forgot-progress" aria-label={"Step " + step + " of 3"}>
          {[1, 2, 3].map((item) => (
            <div className={"forgot-progress-step" + (step >= item ? " active" : "")} key={item}>
              <span>{item}</span>
              <small>{item === 1 ? "Mobile" : item === 2 ? "Account" : "Password"}</small>
            </div>
          ))}
        </div>

        <form className="forgot-form" onSubmit={submit}>
          {step === 1 && (
            <>
              <div className="forgot-step-title"><h2>Step 1 — Verify your identity</h2><p>Enter the full name and mobile number registered to your account.</p></div>
              <label className="forgot-field">
                <span>Registered full name</span>
                <input value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" placeholder="Enter your full name" required minLength={2} maxLength={80} />
              </label>
              <label className="forgot-field">
                <span>Registered mobile number</span>
                <input value={mobile} onChange={(e) => setMobile(e.target.value.replace(/[^0-9+]/g, "").slice(0, 14))} inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" required maxLength={14} />
              </label>
            </>
          )}

          {step === 2 && (
            <>
              <div className="forgot-step-title"><h2>Step 2 — Confirm account details</h2><p>Enter the email address and 8-digit Customer ID saved in your profile.</p></div>
              <div className="forgot-readonly">Mobile verified: <strong>{mobile}</strong></div>
              <label className="forgot-field">
                <span>Registered email address</span>
                <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" placeholder="name@example.com" required maxLength={254} />
              </label>
              <label className="forgot-field">
                <span>8-digit Customer ID</span>
                <input value={customerId} onChange={(e) => setCustomerId(e.target.value.replace(/[^0-9]/g, "").slice(0, 8))} inputMode="numeric" placeholder="Enter Customer ID" required minLength={8} maxLength={8} pattern="[1-9][0-9]{7}" />
              </label>
            </>
          )}

          {step === 3 && !success && (
            <>
              <div className="forgot-step-title"><h2>Step 3 — Create a new password</h2><p>Choose a strong password you have not used before.</p></div>
              <label className="forgot-field">
                <span>New password</span>
                <input value={newPassword} onChange={(e) => setNewPassword(e.target.value.replace(/[^\x20-\x7E]/g, ""))} type="password" autoComplete="new-password" placeholder="Enter new password" required minLength={8} maxLength={72} />
              </label>
              <label className="forgot-field">
                <span>Confirm new password</span>
                <input value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value.replace(/[^\x20-\x7E]/g, ""))} type="password" autoComplete="new-password" placeholder="Re-enter new password" required minLength={8} maxLength={72} />
              </label>
            </>
          )}

          {message && <p className={"forgot-message" + (success ? " success" : "")} role="status" aria-live="polite">{message}</p>}

          {!success && (
            <button className="forgot-submit" type="submit" disabled={submitting}>
              {submitting ? "Please wait…" : step === 3 ? "Update password" : "Continue"}
              {!submitting && <PremiumIcon name="chevron" size={18} />}
            </button>
          )}
          {step > 1 && !success && (
            <button className="forgot-back" type="button" disabled={submitting} onClick={() => { setMessage(""); setStep((step - 1) as Step); }}>
              Back to previous step
            </button>
          )}
          {success && <Link className="forgot-submit forgot-login-link" href="/Client/Auth/Login/">Go to sign in <PremiumIcon name="chevron" size={18} /></Link>}
        </form>

        <div className="forgot-footer"><Link href="/Client/Auth/Login/">Back to sign in</Link></div>
      </section>
    </SiteShell>
  );
}

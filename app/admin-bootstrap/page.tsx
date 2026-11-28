"use client";

import { useState } from "react";

const SUPABASE_URL = "https://vdmvgafybznsdyfartfo.supabase.co";
const PUBLISHABLE_KEY = "sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";
const SESSION_KEY = "lotto-auth-session";
const TARGET_USER_ID = "aa3e1a19-c944-4c93-b916-adf5d23dc9b1";

export default function AdminBootstrapPage() {
  const [status, setStatus] = useState("এই ডিভাইসে Lotto BD-তে Md Rasedul Islam অ্যাকাউন্টে লগইন থাকা অবস্থায় নিচের বাটনে চাপ দিন।");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function assignAdminRole() {
    if (busy || done) return;
    setBusy(true);
    setStatus("লগইন সেশন যাচাই করা হচ্ছে…");
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) throw new Error("লগইন সেশন পাওয়া যায়নি। Lotto BD-তে লগইন করে আবার এই পেজে আসুন।");
      const stored = JSON.parse(raw);
      const token = stored?.session?.access_token;
      const userId = stored?.user?.id;
      if (!token || userId !== TARGET_USER_ID) {
        throw new Error("সঠিক Md Rasedul Islam অ্যাকাউন্টের সক্রিয় লগইন সেশন পাওয়া যায়নি। অন্য অ্যাকাউন্ট দিয়ে চেষ্টা করবেন না।");
      }

      setStatus("নিরাপদ সার্ভার যাচাই চলছে…");
      const response = await fetch(SUPABASE_URL + "/functions/v1/admin-bootstrap-self", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": PUBLISHABLE_KEY,
          "Authorization": "Bearer " + token
        },
        body: JSON.stringify({}),
        cache: "no-store"
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.success !== true || result.is_admin !== true) {
        throw new Error(typeof result.error === "string" ? result.error : "Admin role নিশ্চিত করা যায়নি।");
      }
      setDone(true);
      setStatus("সফল! Md Rasedul Islam অ্যাকাউন্টে Admin role সেট ও যাচাই করা হয়েছে। এখন এই অস্থায়ী পেজটি বন্ধ করতে পারেন।");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "অনুরোধ সম্পন্ন হয়নি।");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", background: "#071426", color: "#eaf2ff", display: "grid", placeItems: "center", padding: 24, fontFamily: "Arial, sans-serif" }}>
      <section style={{ width: "100%", maxWidth: 460, background: "#10233c", border: "1px solid #244361", borderRadius: 18, padding: 24, boxSizing: "border-box" }}>
        <p style={{ color: "#58d6c5", fontSize: 12, letterSpacing: 1.5, fontWeight: 700 }}>LOTTO BD · SECURE SETUP</p>
        <h1 style={{ fontSize: 25, margin: "8px 0 12px" }}>Admin Role Setup</h1>
        <p style={{ color: "#b9c9dc", lineHeight: 1.6, fontSize: 14 }}>এই একবারের নিরাপদ ধাপটি শুধু নির্ধারিত অ্যাকাউন্টের পরিচয় যাচাই করে Admin role সেট করবে। কোনো Secret Key বা Token এখানে দেখানো বা কপি করা হবে না।</p>
        <div role="status" aria-live="polite" style={{ margin: "20px 0", padding: 14, borderRadius: 12, background: "#091a2d", color: done ? "#65e0bd" : "#d7e4f3", lineHeight: 1.6, fontSize: 14 }}>{status}</div>
        <button onClick={assignAdminRole} disabled={busy || done} style={{ width: "100%", padding: 14, border: 0, borderRadius: 10, background: done ? "#286b5d" : "#168f91", color: "white", fontWeight: 700, fontSize: 15, opacity: busy ? 0.7 : 1 }}>
          {done ? "Admin Role Verified" : busy ? "যাচাই চলছে…" : "নিরাপদে Admin Role সেট করুন"}
        </button>
        <p style={{ color: "#8298b2", fontSize: 11, lineHeight: 1.5, marginTop: 16 }}>শুধু নির্দিষ্ট User ID-এর বৈধ লগইন সেশন গ্রহণ করা হবে। এই পেজে অন্য কোনো অ্যাকাউন্টের জন্য Role পরিবর্তন করা যাবে না।</p>
      </section>
    </main>
  );
}

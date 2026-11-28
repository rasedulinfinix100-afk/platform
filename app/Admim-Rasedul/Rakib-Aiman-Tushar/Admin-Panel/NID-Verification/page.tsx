"use client";

import "./page.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  adminVerificationRequest,
  NIDChanges,
  NIDVerification,
} from "@/components/adminVerificationApi";

type ListResponse = { records: NIDVerification[]; page: number; limit: number; total: number; has_more: boolean };
type DocumentResponse = { signed_url: string; expires_in: number };

const EMPTY_DRAFT: NIDChanges = {
  nid_full_name: "",
  nid_father_name: "",
  nid_mother_name: "",
  nid_date_of_birth: "",
  nid_district: "",
  nid_full_address: "",
};

function formatDate(value: string | null) {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not available" : date.toLocaleString();
}

export default function NIDVerificationManagement() {
  const [records, setRecords] = useState<NIDVerification[]>([]);
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<NIDVerification | null>(null);
  const [draft, setDraft] = useState<NIDChanges>(EMPTY_DRAFT);
  const [reason, setReason] = useState("");
  const [reviewSelected, setReviewSelected] = useState<NIDVerification | null>(null);
  const [reviewDecision, setReviewDecision] = useState<"approved" | "rejected">("approved");
  const [reviewReason, setReviewReason] = useState("");

  const load = useCallback(async (nextPage = 1) => {
    setLoading(true);
    setError("");
    try {
      const result = await adminVerificationRequest<ListResponse>({
        action: "verifications.list",
        page: nextPage,
        limit: 20,
        status,
      });
      setRecords(result.records);
      setPage(result.page);
      setHasMore(result.has_more);
      setTotal(result.total);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load NID verification records.");
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => { void load(1); }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return records;
    return records.filter((record) =>
      [record.full_name, record.mobile, record.nid_full_name, record.nid_district]
        .some((value) => String(value ?? "").toLowerCase().includes(term))
    );
  }, [records, search]);

  function openEditor(record: NIDVerification) {
    setSelected(record);
    setDraft({
      nid_full_name: record.nid_full_name ?? "",
      nid_father_name: record.nid_father_name ?? "",
      nid_mother_name: record.nid_mother_name ?? "",
      nid_date_of_birth: record.nid_date_of_birth ?? "",
      nid_district: record.nid_district ?? "",
      nid_full_address: record.nid_full_address ?? "",
    });
    setReason("");
    setError("");
  }

  function openReview(record: NIDVerification, decision: "approved" | "rejected") {
    setReviewSelected(record);
    setReviewDecision(decision);
    setReviewReason("");
    setError("");
  }

  async function submitReview() {
    if (!reviewSelected) return;
    if (reviewDecision === "rejected" && reviewReason.trim().length < 5) {
      setError("A rejection reason of at least 5 characters is required.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await adminVerificationRequest({
        action: "verifications.review",
        verification_id: reviewSelected.id,
        decision: reviewDecision,
        reason: reviewReason,
      });
      setNotice(reviewDecision === "approved"
        ? "NID verification approved. Approved details and audit history were updated."
        : "NID verification rejected. The reason was saved in the review record and audit history.");
      setReviewSelected(null);
      await load(page);
    } catch (e) {
      setError(e instanceof Error ? e.message : "NID review could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function openDocument(record: NIDVerification) {
    const popup = window.open("about:blank", "_blank");
    if (!popup) {
      setError("Your browser blocked the document window. Allow pop-ups and try again.");
      return;
    }
    popup.opener = null;
    setError("");
    try {
      const result = await adminVerificationRequest<DocumentResponse>({
        action: "verifications.document-url",
        verification_id: record.id,
      });
      popup.location.href = result.signed_url;
    } catch (e) {
      popup.close();
      setError(e instanceof Error ? e.message : "Could not open the NID document.");
    }
  }

  async function save() {
    if (!selected) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await adminVerificationRequest({
        action: "verifications.update",
        verification_id: selected.id,
        changes: draft,
        reason,
      });
      setNotice("NID information updated. The change has been recorded in Admin Audit Log.");
      setSelected(null);
      await load(page);
    } catch (e) {
      setError(e instanceof Error ? e.message : "NID information could not be updated.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="nid-admin-page">
      <header className="nid-admin-heading">
        <div>
          <span className="nid-eyebrow">IDENTITY & COMPLIANCE</span>
          <h1>NID Verification</h1>
          <p>Review submitted identity records and securely correct NID details.</p>
        </div>
        <span className="nid-admin-only">ADMIN ONLY</span>
      </header>

      <div className="nid-admin-toolbar">
        <input value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="Search this page by name, mobile or district" aria-label="Search visible verification records" />
        <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}
          aria-label="Filter verification status">
          <option value="all">All statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="needs_resubmission">Needs resubmission</option>
        </select>
        <button type="button" onClick={() => void load(page)} disabled={loading}>Refresh</button>
      </div>

      {error && <p className="nid-alert nid-error" role="alert">{error}</p>}
      {notice && <p className="nid-alert nid-success" role="status">{notice}</p>}

      <div className="nid-list-summary">
        <span>{total} verification record{total === 1 ? "" : "s"}</span>
        <span>Page {page}</span>
      </div>

      {loading ? <div className="nid-empty">Loading verification records…</div>
        : filtered.length === 0 ? <div className="nid-empty">
          {records.length === 0 ? "No NID verification submissions yet." : "No matching records on this page."}
        </div>
        : <div className="nid-record-list">
          {filtered.map((record) => (
            <article className="nid-record" key={record.id}>
              <div className="nid-record-top">
                <div className="nid-person">
                  <span className="nid-avatar">{(record.full_name || "U").slice(0, 1).toUpperCase()}</span>
                  <div>
                    <strong>{record.full_name || "Unnamed user"}</strong>
                    <span>{record.mobile || "Mobile unavailable"}</span>
                    <small>Submitted: {formatDate(record.submitted_at)}</small>
                  </div>
                </div>
                <span className={"nid-status " + record.status}>{record.status.replaceAll("_", " ")}</span>
              </div>
              <div className="nid-record-details">
                <div><span>NID name</span><strong>{record.nid_full_name || "Not provided"}</strong></div>
                <div><span>District</span><strong>{record.nid_district || "Not provided"}</strong></div>
                <div><span>Date of birth</span><strong>{record.nid_date_of_birth || "Not provided"}</strong></div>
                <div><span>Document</span><strong>{record.has_document ? "Private file available" : "No file path"}</strong></div>
              </div>
              <div className="nid-record-actions">
                <button type="button" className="nid-secondary" disabled={!record.has_document} onClick={() => void openDocument(record)}>View NID document</button>
                <button type="button" onClick={() => openEditor(record)}>Edit NID details</button>
                {record.status === "pending" && <>
                  <button type="button" className="nid-approve" onClick={() => openReview(record, "approved")}>Approve</button>
                  <button type="button" className="nid-reject" onClick={() => openReview(record, "rejected")}>Reject</button>
                </>}
              </div>
            </article>
          ))}
        </div>}

      <footer className="nid-pagination">
        <button type="button" disabled={page <= 1 || loading} onClick={() => void load(page - 1)}>Previous</button>
        <span>Page {page}</span>
        <button type="button" disabled={!hasMore || loading} onClick={() => void load(page + 1)}>Next</button>
      </footer>

      {selected && <div className="nid-modal-backdrop">
        <section className="nid-edit-modal" role="dialog" aria-modal="true" aria-labelledby="nid-edit-title">
          <header>
            <div><span className="nid-eyebrow">CONTROLLED DATA EDIT</span><h2 id="nid-edit-title">Edit NID details</h2></div>
            <button type="button" className="nid-close" onClick={() => setSelected(null)} disabled={saving} aria-label="Close">×</button>
          </header>
          <p className="nid-modal-user">{selected.full_name} · {selected.mobile} · <span className={"nid-status " + selected.status}>{selected.status.replaceAll("_", " ")}</span></p>
          <div className="nid-form-grid">
            <label>Full name on NID<input maxLength={150} value={draft.nid_full_name ?? ""} onChange={(e) => setDraft(v => ({...v,nid_full_name:e.target.value}))}/></label>
            <label>Father&apos;s name<input maxLength={150} value={draft.nid_father_name ?? ""} onChange={(e) => setDraft(v => ({...v,nid_father_name:e.target.value}))}/></label>
            <label>Mother&apos;s name<input maxLength={150} value={draft.nid_mother_name ?? ""} onChange={(e) => setDraft(v => ({...v,nid_mother_name:e.target.value}))}/></label>
            <label>Date of birth<input type="date" value={draft.nid_date_of_birth ?? ""} onChange={(e) => setDraft(v => ({...v,nid_date_of_birth:e.target.value}))}/></label>
            <label>District<input maxLength={100} value={draft.nid_district ?? ""} onChange={(e) => setDraft(v => ({...v,nid_district:e.target.value}))}/></label>
            <label className="nid-address-field">Full address<textarea maxLength={1000} rows={3} value={draft.nid_full_address ?? ""} onChange={(e) => setDraft(v => ({...v,nid_full_address:e.target.value}))}/></label>
          </div>
          <label className="nid-reason-field">Reason for correction (required)<textarea maxLength={300} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain why this NID information is being corrected (at least 5 characters)"/></label>
          <p className="nid-edit-note">Status will not change. If this record is already approved, the approved NID details will be updated in the same database transaction. Audit logging is mandatory.</p>
          <div className="nid-modal-actions">
            <button type="button" className="nid-secondary" onClick={() => setSelected(null)} disabled={saving}>Cancel</button>
            <button type="button" onClick={() => void save()} disabled={saving || reason.trim().length < 5 || !Object.values(draft).every(value => String(value ?? "").trim().length > 0)}>
              {saving ? "Saving…" : "Save NID corrections"}
            </button>
          </div>
        </section>
      </div>}
      {reviewSelected && <div className="nid-modal-backdrop">
        <section className="nid-edit-modal nid-review-modal" role="dialog" aria-modal="true" aria-labelledby="nid-review-title">
          <header>
            <div>
              <span className="nid-eyebrow">ADMIN VERIFICATION DECISION</span>
              <h2 id="nid-review-title">{reviewDecision === "approved" ? "Approve NID verification?" : "Reject NID verification?"}</h2>
            </div>
            <button type="button" className="nid-close" onClick={() => setReviewSelected(null)} disabled={saving} aria-label="Close">×</button>
          </header>
          <p className="nid-modal-user">{reviewSelected.full_name} · {reviewSelected.mobile}</p>
          {reviewDecision === "approved"
            ? <p className="nid-edit-note">Approval will make this submission the user&apos;s active approved NID record. If an older approved record exists, it remains active until this approval succeeds.</p>
            : <label className="nid-reason-field">Rejection reason (required)<textarea maxLength={1000} rows={4} value={reviewReason} onChange={(e) => setReviewReason(e.target.value)} placeholder="Explain why this NID submission is rejected (at least 5 characters)." /></label>}
          {reviewDecision === "approved" && <label className="nid-reason-field">Review note (optional)<textarea maxLength={1000} rows={3} value={reviewReason} onChange={(e) => setReviewReason(e.target.value)} placeholder="Optional internal review note." /></label>}
          <div className="nid-modal-actions">
            <button type="button" className="nid-secondary" onClick={() => setReviewSelected(null)} disabled={saving}>Cancel</button>
            <button type="button" className={reviewDecision === "approved" ? "nid-approve" : "nid-reject"} onClick={() => void submitReview()} disabled={saving || (reviewDecision === "rejected" && reviewReason.trim().length < 5)}>
              {saving ? "Saving…" : reviewDecision === "approved" ? "Confirm approval" : "Confirm rejection"}
            </button>
          </div>
        </section>
      </div>}
    </section>
  );
}

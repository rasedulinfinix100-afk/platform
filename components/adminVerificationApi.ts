const SUPABASE_URL = "https://vdmvgafybznsdyfartfo.supabase.co";
const PUBLISHABLE_KEY = "sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";
const SESSION_KEY = "lotto-auth-session";

export type NIDVerification = {
  id: string;
  user_id: string;
  full_name: string;
  mobile: string;
  document_type: "NID";
  status: "pending" | "approved" | "rejected" | "needs_resubmission";
  submitted_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  rejection_reason: string | null;
  nid_full_name: string | null;
  nid_father_name: string | null;
  nid_mother_name: string | null;
  nid_date_of_birth: string | null;
  nid_district: string | null;
  nid_full_address: string | null;
  has_document: boolean;
};

export type NIDChanges = Partial<Pick<NIDVerification,
  "nid_full_name" | "nid_father_name" | "nid_mother_name" |
  "nid_date_of_birth" | "nid_district" | "nid_full_address"
>>;

export function getAdminVerificationToken(): string | null {
  try {
    const value = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null");
    return value?.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export async function adminVerificationRequest<T>(body: Record<string, unknown>): Promise<T> {
  const token = getAdminVerificationToken();
  if (!token) throw new Error("Please sign in with the administrator account.");
  const response = await fetch(SUPABASE_URL + "/functions/v1/admin-profile-verification", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": PUBLISHABLE_KEY,
      "Authorization": "Bearer " + token,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof result.error === "string" ? result.error : "NID verification request failed.");
  }
  return result as T;
}

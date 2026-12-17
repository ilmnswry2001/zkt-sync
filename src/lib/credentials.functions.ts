import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type PublicCredentialResult = {
  found: boolean;
  credential_kind?: "employee_id" | "security_clearance";
  entity_type?: "employee" | "vehicle" | "machinery";
  is_valid: boolean;
  reason_code:
    | "valid"
    | "expired"
    | "revoked"
    | "replaced"
    | "superseded"
    | "clearance_expired"
    | "clearance_revoked"
    | "not_found";
  card_no?: string | null;
  company_name?: string | null;
  company_slogan?: string | null;
  holder_name?: string | null;
  identifier?: string | null;
  position?: string | null;
  department?: string | null;
  photo_url?: string | null;
  clearance_no?: string | null;
  clearance_kind?: "temporary" | "six_months" | null;
  clearance_expires_at?: string | null;
  issued_at?: string | null;
  expires_at?: string | null;
  status?: string | null;
};

export const verifyPublicCredential = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ token: z.string().trim().min(1).max(128) }).parse(d))
  .handler(async ({ data }): Promise<PublicCredentialResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await (supabaseAdmin as any).rpc("verify_credential", {
      p_token: data.token,
    });
    if (error) throw new Error(error.message);
    const result = (raw ?? {
      found: false,
      is_valid: false,
      reason_code: "not_found",
    }) as PublicCredentialResult & { photo_path?: string | null };

    let photoUrl: string | null = null;
    if (result.found && result.photo_path) {
      const { data: signed } = await supabaseAdmin.storage
        .from("employee-id-photos")
        .createSignedUrl(result.photo_path, 300);
      photoUrl = signed?.signedUrl ?? null;
    }

    const { photo_path: _ignored, ...safeResult } = result;
    return {
      ...safeResult,
      photo_url: photoUrl,
    };
  });

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAndSendForLease } from "@/lib/termination-letters/service";

// Staff: create the municipality contract-cancellation letter for a lease
// (if it has none) and WhatsApp / email the tenant the signing link. Called
// from the move-out form when the box is ticked, and by the Send / Resend
// button on the tenant page (resend: true). Goes through the user's RLS
// client, so only their own properties are reachable.

const schema = z.object({ lease_id: z.string().uuid(), resend: z.boolean().optional() });

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });

  const result = await createAndSendForLease(supabase, parsed.data.lease_id, {
    origin: request.nextUrl.origin,
    createdBy: user.id,
    resend: parsed.data.resend,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.error === "lease_not_found" ? 404 : 500 });
  }
  return NextResponse.json({
    letter_id: result.letterId,
    created: result.created,
    status: result.status,
    sent: result.sent,
    owner_signature_missing: result.ownerSignatureMissing,
    whatsapp: result.outcome?.whatsapp ?? null,
    email: result.outcome?.email ?? null,
  });
}

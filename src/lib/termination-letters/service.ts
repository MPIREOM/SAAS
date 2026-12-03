import { randomBytes } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  sendMaintenanceMessage,
  type MaintenanceTemplate,
  type SendResult,
  type TenantRecipient,
} from "@/lib/maintenance/whatsapp";
import { buildReminderEmailHtml, sendEmail } from "@/lib/email/client";
import { tenantLang } from "@/lib/agreements/whatsapp";
import { renderTerminationLetterPdf, type TerminationLetterPdfData } from "./pdf";

// Server-side logic for the municipality contract-cancellation letter the
// tenant signs on moving out. Same shape as the building-rules agreement
// (lib/agreements/service.ts): callers pass the Supabase client: the
// service role for the public signing page and the cron, the user's RLS
// client for staff routes.

/** Reminders go out this long after the previous message, at most MAX_REMINDERS times. */
export const REMINDER_INTERVAL_HOURS = [24, 48];
export const MAX_REMINDERS = REMINDER_INTERVAL_HOURS.length;

type Lang = "en" | "ar";
type LetterStatus = "pending" | "signed" | "cancelled";
type MessageKind = "request" | "reminder" | "signed";

interface LetterRow {
  id: string;
  tenant_id: string;
  unit_id: string;
  lease_id: string;
  token: string;
  status: LetterStatus;
  letter_date: string;
  contract_number: string | null;
  public_origin: string | null;
  sent_at: string | null;
  last_sent_at: string | null;
  reminder_count: number;
  signed_at: string | null;
  signer_name: string | null;
  file_url: string | null;
}

const LETTER_COLUMNS =
  "id, tenant_id, unit_id, lease_id, token, status, letter_date, contract_number, public_origin, sent_at, last_sent_at, reminder_count, signed_at, signer_name, file_url";

type LetterTenant = TenantRecipient & { id: string; email: string | null };

export interface LetterContext {
  letter: LetterRow;
  tenant: LetterTenant;
  unitNumber: string;
  propertyName: string;
  /** Number on the signed letter, else the latest contract on file for the tenant + unit. */
  contractNumber: string | null;
  /** The owner's saved signature (PNG / JPEG data URL), if any. */
  ownerSignature: string | null;
}

const CONTEXT_SELECT = `${LETTER_COLUMNS}, tenants(id, full_name, phone, email, language_preference, notifications_enabled), units(unit_number, properties(name, owners(signature_image)))`;

interface ContextRow extends LetterRow {
  tenants: LetterTenant | null;
  units: {
    unit_number: string;
    properties: { name: string; owners: { signature_image: string | null } | null } | null;
  } | null;
}

async function latestContractNumber(db: SupabaseClient, tenantId: string, unitId: string): Promise<string | null> {
  const { data } = await db
    .from("municipality_contracts")
    .select("contract_number")
    .eq("tenant_id", tenantId)
    .eq("unit_id", unitId)
    .order("end_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.contract_number as string | undefined)?.trim() || null;
}

export async function loadLetterContext(
  db: SupabaseClient,
  by: { id: string } | { token: string }
): Promise<LetterContext | null> {
  const query = db.from("termination_letters").select(CONTEXT_SELECT);
  const { data } = await ("id" in by ? query.eq("id", by.id) : query.eq("token", by.token)).maybeSingle();
  const row = data as unknown as ContextRow | null;
  if (!row?.tenants || !row.units) return null;
  const { tenants, units, ...letter } = row;
  return {
    letter,
    tenant: tenants,
    unitNumber: units.unit_number,
    propertyName: units.properties?.name ?? "",
    contractNumber:
      letter.status === "signed"
        ? letter.contract_number
        : await latestContractNumber(db, letter.tenant_id, letter.unit_id),
    ownerSignature: units.properties?.owners?.signature_image || null,
  };
}

// ── Messages ──────────────────────────────────────────────────────────────
// NOT YET SUBMITTED TO META (like the agreement templates): until these
// are approved every WhatsApp send falls back to free-form text, which
// only reaches tenants who messaged the business number in the last 24
// hours. The email copy still goes out.

// {{1}} tenant name, {{2}} unit, {{3}} property, {{4}} link
const TEMPLATES: Record<MessageKind, Record<Lang, MaintenanceTemplate>> = {
  request: {
    en: {
      name: "termination_letter_request_en",
      language: "en",
      body: [
        "Dear {{1}},",
        "",
        "To close your rent contract for unit {{2}}, {{3}} with the municipality, please sign the cancellation letter here. It takes about a minute:",
        "{{4}}",
        "",
        "Thank you,",
        "MPIRE Property Management",
      ].join("\n"),
      example: ["Ahmed Al Balushi", "12", "Bousher Ameen Mosque", "https://example.com/en/termination-letter/abc123"],
    },
    ar: {
      name: "termination_letter_request_ar",
      language: "ar",
      body: [
        "عزيزنا {{1}}،",
        "",
        "لإلغاء عقد إيجار الوحدة {{2}}، {{3}} لدى البلدية، يرجى التوقيع على خطاب الإلغاء من هنا، ولن يستغرق ذلك أكثر من دقيقة:",
        "{{4}}",
        "",
        "شكراً لكم،",
        "MPIRE لإدارة العقارات",
      ].join("\n"),
      example: ["أحمد البلوشي", "12", "بوشر مسجد الأمين", "https://example.com/ar/termination-letter/abc123"],
    },
  },
  reminder: {
    en: {
      name: "termination_letter_reminder_en",
      language: "en",
      body: [
        "Dear {{1}},",
        "",
        "A reminder that the letter cancelling your rent contract for unit {{2}}, {{3}} with the municipality is still waiting for your signature. Please sign it here:",
        "{{4}}",
        "",
        "Thank you,",
        "MPIRE Property Management",
      ].join("\n"),
      example: ["Ahmed Al Balushi", "12", "Bousher Ameen Mosque", "https://example.com/en/termination-letter/abc123"],
    },
    ar: {
      name: "termination_letter_reminder_ar",
      language: "ar",
      body: [
        "عزيزنا {{1}}،",
        "",
        "نذكّركم بأن خطاب إلغاء عقد إيجار الوحدة {{2}}، {{3}} لدى البلدية لا يزال بانتظار توقيعكم. يرجى التوقيع من هنا:",
        "{{4}}",
        "",
        "شكراً لكم،",
        "MPIRE لإدارة العقارات",
      ].join("\n"),
      example: ["أحمد البلوشي", "12", "بوشر مسجد الأمين", "https://example.com/ar/termination-letter/abc123"],
    },
  },
  signed: {
    en: {
      name: "termination_letter_signed_en",
      language: "en",
      body: [
        "Dear {{1}},",
        "",
        "Thank you for signing the letter cancelling your rent contract for unit {{2}}, {{3}}. You can download your copy here:",
        "{{4}}",
        "",
        "Thank you,",
        "MPIRE Property Management",
      ].join("\n"),
      example: ["Ahmed Al Balushi", "12", "Bousher Ameen Mosque", "https://example.com/en/termination-letter/abc123"],
    },
    ar: {
      name: "termination_letter_signed_ar",
      language: "ar",
      body: [
        "عزيزنا {{1}}،",
        "",
        "شكراً لتوقيعكم على خطاب إلغاء عقد إيجار الوحدة {{2}}، {{3}}. يمكنكم تحميل نسختكم من هنا:",
        "{{4}}",
        "",
        "شكراً لكم،",
        "MPIRE لإدارة العقارات",
      ].join("\n"),
      example: ["أحمد البلوشي", "12", "بوشر مسجد الأمين", "https://example.com/ar/termination-letter/abc123"],
    },
  },
};

const EMAIL_COPY: Record<MessageKind, Record<Lang, { subject: string; body: string; button: string }>> = {
  request: {
    en: {
      subject: "Please sign the letter cancelling your rent contract",
      body: "To close your rent contract for unit {unit}, {property} with the municipality, please sign the cancellation letter. It takes about a minute.",
      button: "Read and sign",
    },
    ar: {
      subject: "يرجى توقيع خطاب إلغاء عقد الإيجار",
      body: "لإلغاء عقد إيجار الوحدة {unit}، {property} لدى البلدية، يرجى التوقيع على خطاب الإلغاء، ولن يستغرق ذلك أكثر من دقيقة.",
      button: "القراءة والتوقيع",
    },
  },
  reminder: {
    en: {
      subject: "Reminder: the letter cancelling your rent contract is waiting for your signature",
      body: "The letter cancelling your rent contract for unit {unit}, {property} with the municipality is still waiting for your signature.",
      button: "Read and sign",
    },
    ar: {
      subject: "تذكير: خطاب إلغاء عقد الإيجار بانتظار توقيعكم",
      body: "لا يزال خطاب إلغاء عقد إيجار الوحدة {unit}، {property} لدى البلدية بانتظار توقيعكم.",
      button: "القراءة والتوقيع",
    },
  },
  signed: {
    en: {
      subject: "Your signed contract cancellation letter",
      body: "Thank you for signing the letter cancelling your rent contract for unit {unit}, {property}. Your copy is attached.",
      button: "View signed copy",
    },
    ar: {
      subject: "نسختكم الموقّعة من خطاب إلغاء عقد الإيجار",
      body: "شكراً لتوقيعكم على خطاب إلغاء عقد إيجار الوحدة {unit}، {property}. نسختكم مرفقة بهذه الرسالة.",
      button: "عرض النسخة الموقّعة",
    },
  },
};

export interface SendOutcome {
  whatsapp: { success: boolean; via?: "template" | "text"; error?: string };
  email: { success: boolean; error?: string } | null;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function letterLink(origin: string, lang: Lang, token: string): string {
  return `${origin.replace(/\/+$/, "")}/${lang}/termination-letter/${token}`;
}

async function sendWhatsApp(kind: MessageKind, ctx: LetterContext, link: string): Promise<SendResult> {
  const { tenant } = ctx;
  if (!tenant.phone) return { success: false, error: "tenant has no phone" };
  if (tenant.notifications_enabled === false) return { success: false, error: "tenant notifications disabled" };
  try {
    return await sendMaintenanceMessage(tenant.phone, TEMPLATES[kind][tenantLang(tenant)], [
      tenant.full_name,
      ctx.unitNumber,
      ctx.propertyName,
      link,
    ]);
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function sendLetterEmail(
  kind: MessageKind,
  ctx: LetterContext,
  link: string,
  attachment?: { filename: string; content: Buffer }
): Promise<SendOutcome["email"]> {
  const to = ctx.tenant.email?.trim();
  if (!to || ctx.tenant.notifications_enabled === false) return null;
  const lang = tenantLang(ctx.tenant);
  const copy = EMAIL_COPY[kind][lang];
  const greeting = lang === "ar" ? `عزيزنا ${ctx.tenant.full_name}،` : `Dear ${ctx.tenant.full_name},`;
  const body = copy.body.replace("{unit}", ctx.unitNumber).replace("{property}", ctx.propertyName);
  const html = buildReminderEmailHtml({
    tenantName: ctx.tenant.full_name,
    isRtl: lang === "ar",
    bodyContent: `${escapeHtml(greeting)}<br><br>${escapeHtml(body)}<br><br><a href="${escapeHtml(link)}" style="display:inline-block;background:#C9A84C;color:#0B0A0F;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700;">${copy.button}</a>`,
  });
  try {
    return await sendEmail({ to, subject: copy.subject, html, attachments: attachment ? [attachment] : undefined });
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function deliver(
  kind: MessageKind,
  ctx: LetterContext,
  origin: string,
  attachment?: { filename: string; content: Buffer }
): Promise<SendOutcome> {
  const link = letterLink(origin, tenantLang(ctx.tenant), ctx.letter.token);
  const [whatsapp, email] = await Promise.all([
    sendWhatsApp(kind, ctx, link),
    sendLetterEmail(kind, ctx, link, attachment),
  ]);
  return { whatsapp, email };
}

function sendError(outcome: SendOutcome): string | null {
  if (outcome.whatsapp.success || outcome.email?.success) return null;
  return [outcome.whatsapp.error, outcome.email?.error].filter(Boolean).join("; ") || "not sent";
}

// ── Creating and sending ──────────────────────────────────────────────────

async function findLiveLetter(db: SupabaseClient, leaseId: string) {
  const { data } = await db
    .from("termination_letters")
    .select("id, status, sent_at")
    .eq("lease_id", leaseId)
    .neq("status", "cancelled")
    .maybeSingle();
  return data as { id: string; status: LetterStatus; sent_at: string | null } | null;
}

/**
 * WhatsApp + email the signing link (or a reminder). Records when it went
 * out, or why it didn't, on the letter.
 */
export async function sendLetterLink(
  db: SupabaseClient,
  letterId: string,
  kind: "request" | "reminder",
  fallbackOrigin: string
): Promise<{ ok: true; outcome: SendOutcome } | { ok: false; error: string }> {
  const ctx = await loadLetterContext(db, { id: letterId });
  if (!ctx) return { ok: false, error: "not_found" };
  if (ctx.letter.status !== "pending") return { ok: false, error: `letter_${ctx.letter.status}` };

  const origin = ctx.letter.public_origin || fallbackOrigin;
  const outcome = await deliver(kind, ctx, origin);
  const error = sendError(outcome);
  const now = new Date().toISOString();
  await db
    .from("termination_letters")
    .update({
      ...(error
        ? {}
        : {
            sent_at: ctx.letter.sent_at ?? now,
            last_sent_at: now,
            reminder_count: kind === "reminder" ? ctx.letter.reminder_count + 1 : ctx.letter.reminder_count,
          }),
      public_origin: origin,
      last_send_error: error,
      updated_at: now,
    })
    .eq("id", letterId);
  return { ok: true, outcome };
}

export type CreateAndSendResult =
  | {
      ok: true;
      letterId: string;
      created: boolean;
      sent: boolean;
      status: LetterStatus;
      outcome?: SendOutcome;
      /** No signature saved for the property's owner: the Owner line will be blank. */
      ownerSignatureMissing: boolean;
    }
  | { ok: false; error: string };

/**
 * The letter for a lease, creating it when there is none, and send the
 * signing link unless it already went out (resend: true sends again).
 */
export async function createAndSendForLease(
  db: SupabaseClient,
  leaseId: string,
  opts: { origin: string; createdBy?: string | null; resend?: boolean }
): Promise<CreateAndSendResult> {
  const { data: lease } = await db
    .from("leases")
    .select("id, tenant_id, unit_id, units(properties(owners(signature_image)))")
    .eq("id", leaseId)
    .maybeSingle();
  if (!lease) return { ok: false, error: "lease_not_found" };
  const unit = lease.units as unknown as { properties: { owners: { signature_image: string | null } | null } | null } | null;
  const ownerSignatureMissing = !unit?.properties?.owners?.signature_image;

  let letter = await findLiveLetter(db, leaseId);
  let created = false;
  if (!letter) {
    const { data: inserted, error } = await db
      .from("termination_letters")
      .insert({
        tenant_id: lease.tenant_id,
        unit_id: lease.unit_id,
        lease_id: lease.id,
        token: randomBytes(24).toString("base64url"),
        public_origin: opts.origin,
        created_by: opts.createdBy ?? null,
      })
      .select("id, status, sent_at")
      .single();
    if (error) {
      // Two requests raced to create it: use the one that won.
      if (error.code === "23505") letter = await findLiveLetter(db, leaseId);
      if (!letter) return { ok: false, error: error.message };
    } else {
      letter = inserted as { id: string; status: LetterStatus; sent_at: string | null };
      created = true;
    }
  }

  const base = { ok: true as const, letterId: letter.id, created, status: letter.status, ownerSignatureMissing };
  if (letter.status !== "pending") return { ...base, sent: false };
  if (!created && !opts.resend && letter.sent_at) return { ...base, sent: false };

  const sent = await sendLetterLink(db, letter.id, "request", opts.origin);
  if (!sent.ok) return { ok: false, error: sent.error };
  return { ...base, sent: !sendError(sent.outcome), outcome: sent.outcome };
}

// ── Signing ───────────────────────────────────────────────────────────────

const SIGNATURE_PREFIX = "data:image/png;base64,";
const MAX_SIGNATURE_BYTES = 400_000;

export function pdfDataFor(ctx: LetterContext, tenantSignature: string | null): TerminationLetterPdfData {
  return {
    letterDate: ctx.letter.letter_date,
    contractNumber: ctx.contractNumber,
    ownerSignature: ctx.ownerSignature,
    tenantSignature,
  };
}

export type SignResult =
  | { ok: true; signedAt: string }
  | { ok: false; error: "not_found" | "already_signed" | "cancelled" | "invalid_signature" | "failed"; detail?: string };

/**
 * Sign: render the letter with both signatures, store it in the documents
 * bucket, attach it to the unit, mark the letter signed and send the
 * tenant their copy.
 */
export async function signLetter(
  db: SupabaseClient,
  token: string,
  input: { signerName: string; signatureImage: string; ip: string | null; userAgent: string | null; fallbackOrigin: string }
): Promise<SignResult> {
  const ctx = await loadLetterContext(db, { token });
  if (!ctx) return { ok: false, error: "not_found" };
  if (ctx.letter.status === "signed") return { ok: false, error: "already_signed" };
  if (ctx.letter.status === "cancelled") return { ok: false, error: "cancelled" };

  if (!input.signatureImage.startsWith(SIGNATURE_PREFIX)) return { ok: false, error: "invalid_signature" };
  const signatureBytes = Buffer.from(input.signatureImage.slice(SIGNATURE_PREFIX.length), "base64");
  if (signatureBytes.length < 100 || signatureBytes.length > MAX_SIGNATURE_BYTES) {
    return { ok: false, error: "invalid_signature" };
  }

  const signedAt = new Date().toISOString();
  let pdfBuffer: Buffer;
  try {
    pdfBuffer = await renderTerminationLetterPdf(pdfDataFor(ctx, input.signatureImage));
  } catch (err) {
    console.error("[termination-letters] PDF render failed", { id: ctx.letter.id, err });
    return { ok: false, error: "failed", detail: "pdf" };
  }

  const label = `${ctx.propertyName} ${ctx.unitNumber} - ${ctx.tenant.full_name}`;
  const fileName = `Contract cancellation letter - ${label}.pdf`;
  const path = `termination-letters/${ctx.letter.unit_id}/${ctx.letter.id}-${Date.now()}.pdf`;
  const { error: uploadError } = await db.storage
    .from("documents")
    .upload(path, pdfBuffer, { contentType: "application/pdf", upsert: false });
  if (uploadError) {
    console.error("[termination-letters] upload failed", { id: ctx.letter.id, error: uploadError.message });
    return { ok: false, error: "failed", detail: "upload" };
  }

  const { data: doc, error: docError } = await db
    .from("documents")
    .insert({
      entity_type: "unit",
      entity_id: ctx.letter.unit_id,
      document_type: "termination_letter",
      file_url: path,
      file_name: fileName,
    })
    .select("id")
    .single();
  if (docError || !doc) {
    await db.storage.from("documents").remove([path]);
    console.error("[termination-letters] document insert failed", { id: ctx.letter.id, error: docError?.message });
    return { ok: false, error: "failed", detail: "document" };
  }

  // Only the first of two simultaneous submissions wins.
  const { data: updated } = await db
    .from("termination_letters")
    .update({
      status: "signed",
      signed_at: signedAt,
      signer_name: input.signerName,
      signer_ip: input.ip,
      signer_user_agent: input.userAgent?.slice(0, 500) ?? null,
      signature_image: input.signatureImage,
      owner_signature_image: ctx.ownerSignature,
      contract_number: ctx.contractNumber,
      document_id: doc.id,
      file_url: path,
      updated_at: signedAt,
    })
    .eq("id", ctx.letter.id)
    .eq("status", "pending")
    .select("id");
  if (!updated || updated.length === 0) {
    await db.from("documents").delete().eq("id", doc.id);
    await db.storage.from("documents").remove([path]);
    return { ok: false, error: "already_signed" };
  }

  await db.from("audit_log").insert({
    user_id: null,
    action: "update",
    entity_type: "termination_letter",
    entity_id: ctx.letter.id,
    metadata: { event: "signed", tenant_id: ctx.tenant.id, unit_id: ctx.letter.unit_id, lease_id: ctx.letter.lease_id },
  });

  try {
    await deliver("signed", ctx, ctx.letter.public_origin || input.fallbackOrigin, {
      filename: "Contract cancellation letter.pdf",
      content: pdfBuffer,
    });
  } catch (err) {
    console.error("[termination-letters] signed copy not sent", { id: ctx.letter.id, err });
  }
  return { ok: true, signedAt };
}

/** The signed PDF, for the tenant's download link. */
export async function downloadSignedPdf(db: SupabaseClient, token: string): Promise<{ file: Blob; name: string } | null> {
  const { data } = await db
    .from("termination_letters")
    .select("status, file_url")
    .eq("token", token)
    .maybeSingle();
  if (!data || data.status !== "signed" || !data.file_url) return null;
  const { data: file } = await db.storage.from("documents").download(data.file_url);
  return file ? { file, name: "Contract cancellation letter.pdf" } : null;
}

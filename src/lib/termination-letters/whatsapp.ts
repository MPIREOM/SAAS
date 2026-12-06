import type { MaintenanceTemplate } from "@/lib/maintenance/whatsapp";

// WhatsApp messages for the municipality contract-cancellation letter: the
// signing link, the reminder and the signed-copy confirmation. Listed in
// template-definitions.ts so the WhatsApp setup page can submit them to
// Meta. Until Meta approves them every send falls back to free-form text,
// which only reaches tenants who messaged the business number in the last
// 24 hours (the email copy still goes out).

type Lang = "en" | "ar";
export type MessageKind = "request" | "reminder" | "signed";

// {{1}} tenant name, {{2}} unit, {{3}} property, {{4}} link
export const TEMPLATES: Record<MessageKind, Record<Lang, MaintenanceTemplate>> = {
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

export const TERMINATION_LETTER_TEMPLATES: MaintenanceTemplate[] = Object.values(TEMPLATES).flatMap((t) => [t.en, t.ar]);

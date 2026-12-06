// Wording of the letter to the municipality cancelling a registered rent
// contract. Shared by the signing page (in the page language) and the PDF
// (English left, Arabic right). The letter is from the owner, so it carries
// no MPIRE letterhead.

export type LetterLang = "en" | "ar";

export interface LetterCopy {
  date: string;
  addressee: string;
  greeting: string;
  /** Goes before the contract number (blank line when there is none). */
  subject: string;
  reference: string;
  owner: string;
  tenant: string;
  declaration: string;
  request: string;
  closing: string;
}

const COPY: Record<LetterLang, LetterCopy> = {
  en: {
    date: "Date",
    addressee: "Directorate General of Muscat Municipality",
    greeting: "After Compliments,",
    subject: "Sub: Terminating Lease Agreement No",
    reference: "With reference to the above subject, and to the lease agreement signed between the",
    owner: "Owner",
    tenant: "Tenant",
    declaration:
      "I, the Owner of the property, herein declare my intent to terminate the above mentioned contract, and I bear all the legal consequences related to the same.",
    request:
      "You are kindly requested to advise the concerned in your department to take the required procedures in this regard.",
    closing: "",
  },
  ar: {
    date: "التاريخ",
    addressee: "المديرية العامة لبلدية مسقط",
    greeting: "تحية طيبة وبعد ،،،",
    subject: "الموضوع: إلغاء عقد إيجار رقم",
    reference: "بالإشارة إلى الموضوع أعلاه، وإلى عقد الإيجار المبرم بين كلاً من",
    owner: "المالك",
    tenant: "والمستأجر",
    declaration:
      "وبعد الاتفاق الذي تم على إلغاء العقد، أتقدم إليكم أنا مالك العقار بطلب إلغاء العقد آنف الذكر وأتحمل كافة المسؤولية القانونية تجاه هذا الإلغاء إن اتضح خلاف ذلك.",
    request: "للتكرم بتوجيه المختصين لديكم نحو عمل اللازم حسب المتبع لديكم في هذا الشأن.",
    closing: "وتفضلوا بقبول وافر الاحترام والتقدير ،،،",
  },
};

export function letterCopy(lang: LetterLang): LetterCopy {
  return COPY[lang];
}

/** 2026-10-07 → "07 / 10 / 2026", as the municipality's form writes it. */
export function formatLetterDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d} / ${m} / ${y}`;
}

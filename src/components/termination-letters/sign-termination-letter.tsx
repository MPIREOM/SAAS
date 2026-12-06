"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CheckCircle2, Download, Eraser, FileSignature } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Shell } from "@/components/agreements/sign-agreement";
import { SignaturePad, type SignaturePadHandle } from "@/components/agreements/signature-pad";
import { formatLetterDate, letterCopy, type LetterLang } from "@/lib/termination-letters/copy";

// The tenant's private signing page for the letter to the municipality
// cancelling their rent contract (linked from WhatsApp / email on
// move-out). Shows the letter in the page language, takes a drawn
// signature, and offers the signed bilingual PDF afterwards.

interface LetterData {
  status: "pending" | "signed";
  letter_date: string;
  contract_number: string | null;
  tenant_name: string;
  unit_number: string;
  property_name: string;
  signed_at: string | null;
  signer_name: string | null;
}

type LoadState = { kind: "loading" } | { kind: "invalid" } | { kind: "ready"; data: LetterData };

const ERROR_KEYS: Record<string, string> = {
  already_signed: "errors.alreadySigned",
  invalid_signature: "errors.signatureRequired",
};

async function fetchLetter(url: string): Promise<LoadState> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return { kind: "invalid" };
    return { kind: "ready", data: (await res.json()) as LetterData };
  } catch {
    return { kind: "invalid" };
  }
}

function formatDate(iso: string | null, locale: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Muscat",
  });
}

export function SignTerminationLetter({ token, locale }: { token: string; locale: string }) {
  const t = useTranslations("terminationLetter");
  const tc = useTranslations("common");
  const lang: LetterLang = locale === "ar" ? "ar" : "en";
  const url = `/api/termination-letter/${encodeURIComponent(token)}`;

  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [name, setName] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [hasInk, setHasInk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pad = useRef<SignaturePadHandle>(null);

  useEffect(() => {
    let cancelled = false;
    fetchLetter(url).then((next) => {
      if (cancelled) return;
      setState(next);
      if (next.kind === "ready") setName(next.data.tenant_name);
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  const onInk = useCallback((ink: boolean) => setHasInk(ink), []);

  const submit = async () => {
    setError("");
    if (name.trim().length < 2) return setError(t("errors.nameRequired"));
    const signature = pad.current?.toDataUrl();
    if (!signature) return setError(t("errors.signatureRequired"));
    if (!accepted) return setError(t("errors.acceptRequired"));
    setBusy(true);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signer_name: name.trim(), signature, accepted: true }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(t(ERROR_KEYS[body.error] ?? "errors.generic"));
        if (body.error === "already_signed") setState(await fetchLetter(url));
      } else {
        setState(await fetchLetter(url));
      }
    } catch {
      setError(t("errors.generic"));
    }
    setBusy(false);
  };

  if (state.kind === "loading") {
    return (
      <Shell title={t("title")}>
        <p className="text-sm text-text-secondary" role="status">
          {tc("loading")}
        </p>
      </Shell>
    );
  }
  if (state.kind === "invalid") {
    return (
      <Shell title={t("title")}>
        <Alert variant="destructive">{t("invalidLink")}</Alert>
      </Shell>
    );
  }

  const { data } = state;
  const copy = letterCopy(lang);
  const otherLocale = lang === "ar" ? "en" : "ar";

  return (
    <Shell
      title={t("title")}
      subtitle={`${data.property_name} · ${data.unit_number}`}
      action={
        <Link
          href={`/${otherLocale}/termination-letter/${encodeURIComponent(token)}`}
          className="text-xs font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus rounded"
          lang={otherLocale}
        >
          {t("switchLanguage")}
        </Link>
      }
    >
      <p className="text-sm text-text-secondary">{t("intro")}</p>

      <section className="bg-surface border border-border rounded-xl shadow-card p-5 space-y-4 text-sm text-text-primary leading-relaxed">
        <div>
          <p>
            {copy.date}: <span className="tabular-nums ltr-nums">{formatLetterDate(data.letter_date)}</span>
          </p>
          <p className="font-medium">{copy.addressee}</p>
        </div>
        <p>{copy.greeting}</p>
        <p className="font-semibold">
          {copy.subject}{" "}
          {data.contract_number ? <span className="tabular-nums ltr-nums">{data.contract_number}</span> : null}
        </p>
        <p>{copy.reference}</p>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <dt className="text-[12.5px] font-medium text-text-secondary">{copy.owner}</dt>
            <dd className="mt-0.5 text-text-secondary">{t("ownerSigns")}</dd>
          </div>
          <div>
            <dt className="text-[12.5px] font-medium text-text-secondary">{copy.tenant}</dt>
            <dd className="mt-0.5 font-medium">{data.tenant_name}</dd>
          </div>
        </dl>
        <p>{copy.declaration}</p>
        <p>{copy.request}</p>
        {copy.closing ? <p>{copy.closing}</p> : null}
        <p className="text-xs text-text-secondary">{t("bilingualNote")}</p>
      </section>

      {data.status === "signed" ? (
        <section className="bg-surface border border-success/30 rounded-xl p-5 space-y-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 aria-hidden="true" className="h-6 w-6 text-success shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-text-primary font-display">{t("signedTitle")}</h2>
              <p className="text-sm text-text-secondary mt-1">
                {t("signedBy", { name: data.signer_name ?? data.tenant_name, date: formatDate(data.signed_at, locale) })}
              </p>
            </div>
          </div>
          <a href={`${url}/pdf`} target="_blank" rel="noopener noreferrer" className={buttonVariants()}>
            <Download aria-hidden="true" className="h-4 w-4" />
            {t("downloadCopy")}
          </a>
        </section>
      ) : (
        <section className="bg-surface border border-border rounded-xl shadow-card p-5 space-y-4">
          <h2 className="text-base font-semibold text-text-primary font-display">{t("signHeading")}</h2>
          <Input label={t("fullName")} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-foreground">{t("signature")}</span>
              <Button type="button" variant="ghost" size="sm" onClick={() => pad.current?.clear()} disabled={!hasInk}>
                <Eraser aria-hidden="true" className="h-3.5 w-3.5" />
                {t("clear")}
              </Button>
            </div>
            <SignaturePad ref={pad} label={t("signatureArea")} onChange={onInk} />
            <p className="text-xs text-text-secondary">{t("signHint")}</p>
          </div>
          <label className="flex items-start gap-3 text-sm text-text-primary cursor-pointer">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-accent cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            />
            <span>{t("accept")}</span>
          </label>
          {error && <Alert variant="destructive">{error}</Alert>}
          <Button type="button" size="lg" onClick={submit} loading={busy} className="w-full sm:w-auto">
            <FileSignature aria-hidden="true" className="h-4 w-4" />
            {t("submit")}
          </Button>
        </section>
      )}
    </Shell>
  );
}

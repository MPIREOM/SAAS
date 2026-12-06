"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Eraser, PenLine, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SignaturePad, type SignaturePadHandle } from "@/components/agreements/signature-pad";

// The owner's signature, saved once on the owner and placed on the
// municipality contract-cancellation letters of their properties. Either
// upload a photo / scan of it or draw it here. Stored as a PNG data URL.

const MAX_WIDTH = 700;
const MAX_HEIGHT = 300;

/** Scale an uploaded image down and re-encode it as a PNG data URL. */
function fileToPngDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, MAX_WIDTH / img.width, MAX_HEIGHT / img.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("canvas"));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image"));
    };
    img.src = url;
  });
}

export function OwnerSignatureField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const t = useTranslations("owners.signature");
  const fileInput = useRef<HTMLInputElement>(null);
  const pad = useRef<SignaturePadHandle>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasInk, setHasInk] = useState(false);
  const [error, setError] = useState("");

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    try {
      onChange(await fileToPngDataUrl(file));
      setDrawing(false);
    } catch {
      setError(t("uploadFailed"));
    }
  }

  return (
    <fieldset className="space-y-3 rounded-xl border border-border bg-surface-elevated p-4">
      <legend className="px-1 text-xs font-medium uppercase tracking-[0.06em] rtl:normal-case rtl:tracking-normal text-text-secondary">
        {t("title")}
      </legend>
      <p className="text-xs text-text-secondary">{t("description")}</p>

      {drawing ? (
        <div className="space-y-2">
          <SignaturePad ref={pad} label={t("drawArea")} onChange={setHasInk} />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={!hasInk}
              onClick={() => {
                const drawn = pad.current?.toDataUrl();
                if (drawn) onChange(drawn);
                setDrawing(false);
                setHasInk(false);
              }}
            >
              <Check aria-hidden="true" className="h-3.5 w-3.5" />
              {t("useDrawn")}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={!hasInk} onClick={() => pad.current?.clear()}>
              <Eraser aria-hidden="true" className="h-3.5 w-3.5" />
              {t("clear")}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDrawing(false)}>
              {t("cancelDraw")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {value ? (
            <div className="flex h-24 items-center justify-center rounded-lg border border-border bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- data URL preview */}
              <img src={value} alt={t("previewAlt")} className="max-h-full max-w-full object-contain" />
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-text-secondary">
              {t("none")}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" onChange={onFile} className="sr-only" tabIndex={-1} aria-hidden="true" />
            <Button type="button" size="sm" variant="secondary" onClick={() => fileInput.current?.click()}>
              <Upload aria-hidden="true" className="h-3.5 w-3.5" />
              {t("upload")}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => setDrawing(true)}>
              <PenLine aria-hidden="true" className="h-3.5 w-3.5" />
              {t("draw")}
            </Button>
            {value && (
              <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>
                <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                {t("remove")}
              </Button>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}

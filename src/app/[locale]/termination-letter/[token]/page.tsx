import { SignTerminationLetter } from "@/components/termination-letters/sign-termination-letter";

export default async function TerminationLetterPage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  return <SignTerminationLetter token={token} locale={locale} />;
}

import { Document, Image, Page, Text, View, StyleSheet, pdf } from "@react-pdf/renderer";
import { ACTIVE_FONT, pdfArabic } from "@/lib/agreements/pdf";
import { formatLetterDate, letterCopy } from "./copy";

// One plain A4 page (the letter is from the owner, so no MPIRE letterhead):
// English on the left, Arabic on the right, row by row, with the owner's
// and the tenant's signatures next to "Owner/" and "Tenant/". No names are
// printed, as on the municipality's own form.

const styles = StyleSheet.create({
  page: {
    fontFamily: ACTIVE_FONT,
    fontSize: 11,
    color: "#1A1A1F",
    paddingTop: 72,
    paddingBottom: 60,
    paddingHorizontal: 64,
  },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 24 },
  en: { width: "48%", lineHeight: 1.1 },
  ar: { width: "48%", textAlign: "right", lineHeight: 1.1 },
  // Label + number as separate runs: mixed in one run the bidi reordering
  // moves the number to the wrong end of the Arabic line.
  arLine: { width: "48%", flexDirection: "row-reverse", flexWrap: "wrap", gap: 4 },
  enLine: { width: "48%", flexDirection: "row", flexWrap: "wrap", gap: 4 },
  party: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", height: 64 },
  partyEn: { flexDirection: "row", alignItems: "center", gap: 14 },
  signature: { height: 52, width: 170, objectFit: "contain", objectPositionX: 0 },
});

export interface TerminationLetterPdfData {
  /** YYYY-MM-DD */
  letterDate: string;
  /** Left blank on the letter when there is none on file. */
  contractNumber: string | null;
  /** PNG / JPEG data URLs; a missing one leaves that line blank. */
  ownerSignature: string | null;
  tenantSignature: string | null;
}

function Party({ en, ar, signature }: { en: string; ar: string; signature: string | null }) {
  return (
    <View style={styles.party} wrap={false}>
      <View style={styles.partyEn}>
        <Text>{`${en}/`}</Text>
        {signature ? (
          // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt
          <Image src={signature} style={styles.signature} />
        ) : null}
      </View>
      <Text>{ar}</Text>
    </View>
  );
}

export function TerminationLetterDocument({ data }: { data: TerminationLetterPdfData }) {
  const en = letterCopy("en");
  const raw = letterCopy("ar");
  // A trailing "،،،" lands at the start of the line in react-pdf, like the
  // full stops pdfArabic drops, so it is left out of the PDF.
  const ar = Object.fromEntries(
    Object.entries(raw).map(([k, v]) => [k, pdfArabic(v.replace(/[\s،]+$/, ""))])
  ) as unknown as typeof raw;
  const number = data.contractNumber?.trim() || "";

  return (
    <Document title={`${en.subject} ${number}`.trim()}>
      <Page size="A4" style={styles.page}>
        <Text>{`${en.date} :  ${formatLetterDate(data.letterDate)}`}</Text>
        <Text style={{ marginTop: 4 }}>{en.addressee}</Text>

        <View style={[styles.row, { marginTop: 26 }]}>
          <Text style={styles.en}>{en.greeting}</Text>
          <Text style={styles.ar}>{ar.greeting}</Text>
        </View>

        <View style={[styles.row, { marginTop: 48 }]}>
          <View style={styles.enLine}>
            <Text>{en.subject}</Text>
            <Text>{number}</Text>
          </View>
          <View style={styles.arLine}>
            <Text>{ar.subject}</Text>
            <Text>{number}</Text>
          </View>
        </View>

        <View style={[styles.row, { marginTop: 22 }]}>
          <Text style={styles.en}>{en.reference}</Text>
          <Text style={styles.ar}>{ar.reference}</Text>
        </View>

        <View style={{ marginTop: 30 }}>
          <Party en={en.owner} ar={ar.owner} signature={data.ownerSignature} />
        </View>
        <View style={{ marginTop: 36 }}>
          <Party en={en.tenant} ar={ar.tenant} signature={data.tenantSignature} />
        </View>

        <View style={[styles.row, { marginTop: 40 }]}>
          <Text style={styles.en}>{en.declaration}</Text>
          <Text style={styles.ar}>{ar.declaration}</Text>
        </View>

        <View style={[styles.row, { marginTop: 24 }]}>
          <Text style={styles.en}>{en.request}</Text>
          <Text style={styles.ar}>{ar.request}</Text>
        </View>

        <Text style={{ marginTop: 70, textAlign: "right" }}>{ar.closing}</Text>
      </Page>
    </Document>
  );
}

export async function renderTerminationLetterPdf(data: TerminationLetterPdfData): Promise<Buffer> {
  const blob = await pdf(<TerminationLetterDocument data={data} />).toBlob();
  return Buffer.from(await blob.arrayBuffer());
}

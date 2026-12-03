-- 058_termination_letters.sql
--
-- Letter to the municipality cancelling a registered rent contract
-- ("Terminating Lease Agreement No ..."), signed by the owner and the
-- tenant when the tenant moves out.
--
-- Staff tick a box on the move-out form (or press Send on the tenant page
-- afterwards). The app creates a termination_letters row for the lease and
-- WhatsApps / emails the tenant a private signing link (token). The tenant
-- signs on their phone; the owner's signature is the image saved on the
-- owner (owners.signature_image). The signed one-page PDF is stored in the
-- documents bucket and attached to the UNIT, like the building-rules
-- agreement. Unsigned letters get up to two reminders from the daily cron
-- (api/cron/agreement-reminders).
--
-- The public signing page goes through the service role, so there are no
-- anon policies.

-- New enum values can't be used in the transaction that adds them.
ALTER TYPE document_type ADD VALUE IF NOT EXISTS 'termination_letter';

-- PNG data URL of the owner's signature, placed on the letters of their
-- properties. Without one the Owner line is left blank to sign by hand.
ALTER TABLE owners ADD COLUMN IF NOT EXISTS signature_image TEXT;

CREATE TABLE IF NOT EXISTS termination_letters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  lease_id UUID NOT NULL REFERENCES leases(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'signed', 'cancelled')),
  -- Date printed on the letter (Muscat date the letter was created).
  letter_date DATE NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Muscat')::date,
  -- Municipality contract number as printed on the signed letter. While
  -- the letter is pending the number is looked up from
  -- municipality_contracts; NULL on a signed letter means it was left
  -- blank to fill in by hand.
  contract_number TEXT,
  -- Origin of the app when the letter was created, for links sent by the
  -- cron (NEXT_PUBLIC_APP_URL is the marketing site in this project).
  public_origin TEXT,
  sent_at TIMESTAMPTZ,
  last_sent_at TIMESTAMPTZ,
  reminder_count INTEGER NOT NULL DEFAULT 0,
  last_send_error TEXT,
  signed_at TIMESTAMPTZ,
  signer_name TEXT,
  signer_ip TEXT,
  signer_user_agent TEXT,
  -- PNG data URLs kept as evidence next to the PDF: the tenant's drawn
  -- signature and the owner signature that was on file when it was signed.
  signature_image TEXT,
  owner_signature_image TEXT,
  document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
  file_url TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One live letter per lease.
CREATE UNIQUE INDEX IF NOT EXISTS idx_termination_letters_live
  ON termination_letters (lease_id) WHERE status <> 'cancelled';
CREATE INDEX IF NOT EXISTS idx_termination_letters_tenant ON termination_letters (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_termination_letters_pending
  ON termination_letters (last_sent_at) WHERE status = 'pending';

ALTER TABLE termination_letters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "termination_letters_select" ON termination_letters;
DROP POLICY IF EXISTS "termination_letters_insert" ON termination_letters;
DROP POLICY IF EXISTS "termination_letters_update" ON termination_letters;

CREATE POLICY "termination_letters_select" ON termination_letters FOR SELECT USING (
  is_super_admin() OR EXISTS (
    SELECT 1 FROM units u WHERE u.id = termination_letters.unit_id AND has_property_access(u.property_id)
  )
);
CREATE POLICY "termination_letters_insert" ON termination_letters FOR INSERT WITH CHECK (
  is_super_admin() OR EXISTS (
    SELECT 1 FROM units u WHERE u.id = termination_letters.unit_id AND has_property_access(u.property_id)
  )
);
CREATE POLICY "termination_letters_update" ON termination_letters FOR UPDATE USING (
  is_super_admin() OR EXISTS (
    SELECT 1 FROM units u WHERE u.id = termination_letters.unit_id AND has_property_access(u.property_id)
  )
);

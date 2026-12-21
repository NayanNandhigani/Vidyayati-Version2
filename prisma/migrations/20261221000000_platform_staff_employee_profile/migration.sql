-- Platform staff employee profile (personal, address, ID, payroll,
-- emergency contact) and their uploaded documents.
-- Additive only: new nullable columns (profile_status has a default) and a
-- new table. Existing rows and data are unchanged.
ALTER TABLE "platform_staff_profiles"
  ADD COLUMN IF NOT EXISTS "date_of_birth" DATE,
  ADD COLUMN IF NOT EXISTS "gender" TEXT,
  ADD COLUMN IF NOT EXISTS "current_address" TEXT,
  ADD COLUMN IF NOT EXISTS "current_city" TEXT,
  ADD COLUMN IF NOT EXISTS "current_state" TEXT,
  ADD COLUMN IF NOT EXISTS "current_pin" TEXT,
  ADD COLUMN IF NOT EXISTS "permanent_address" TEXT,
  ADD COLUMN IF NOT EXISTS "permanent_city" TEXT,
  ADD COLUMN IF NOT EXISTS "permanent_state" TEXT,
  ADD COLUMN IF NOT EXISTS "permanent_pin" TEXT,
  ADD COLUMN IF NOT EXISTS "pan_number" TEXT,
  ADD COLUMN IF NOT EXISTS "id_proof_type" TEXT,
  ADD COLUMN IF NOT EXISTS "id_proof_number" TEXT,
  ADD COLUMN IF NOT EXISTS "employee_code" TEXT,
  ADD COLUMN IF NOT EXISTS "employment_type" TEXT,
  ADD COLUMN IF NOT EXISTS "bank_account_name" TEXT,
  ADD COLUMN IF NOT EXISTS "bank_account_number" TEXT,
  ADD COLUMN IF NOT EXISTS "bank_ifsc" TEXT,
  ADD COLUMN IF NOT EXISTS "monthly_salary" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "emergency_name" TEXT,
  ADD COLUMN IF NOT EXISTS "emergency_relation" TEXT,
  ADD COLUMN IF NOT EXISTS "emergency_phone" TEXT,
  ADD COLUMN IF NOT EXISTS "uan_number" TEXT,
  ADD COLUMN IF NOT EXISTS "profile_status" TEXT NOT NULL DEFAULT 'NOT_STARTED',
  ADD COLUMN IF NOT EXISTS "profile_submitted_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "profile_verified_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "profile_review_note" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "platform_staff_profiles_employee_code_key" ON "platform_staff_profiles"("employee_code");

CREATE TABLE IF NOT EXISTS "platform_staff_documents" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "doc_type" TEXT NOT NULL,
    "original_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_path" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'TO_REVIEW',
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMP(3),
    CONSTRAINT "platform_staff_documents_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "platform_staff_documents_staff_id_idx" ON "platform_staff_documents"("staff_id");

DO $$ BEGIN
  ALTER TABLE "platform_staff_documents" ADD CONSTRAINT "platform_staff_documents_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "platform_staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

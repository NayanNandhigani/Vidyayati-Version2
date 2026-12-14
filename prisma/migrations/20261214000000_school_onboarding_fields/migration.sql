-- New Super Admin onboarding form fields (2026-12-14).
-- Additive and nullable: no existing row or column is changed.
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "school_type" TEXT;
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "year_established" INTEGER;
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "area" TEXT;
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "principal_name" TEXT;
ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "principal_email" TEXT;

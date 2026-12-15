-- Per-student pricing on contracts (onboarding Pricing and billing section).
-- Additive and nullable: existing contracts are unchanged.
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "price_per_student" DECIMAL(10,2);
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "student_count" INTEGER;

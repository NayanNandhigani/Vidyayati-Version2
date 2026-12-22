-- School fees: payments can be recorded against added fees and late fines,
-- discounts reduce a chosen fee, and a late fine stays owed once its term
-- is paid. Additive only: new columns are nullable or have a default, and
-- fee_payments.fee_instalment_id only loses its NOT NULL (every existing
-- row keeps its value). No existing record is changed or removed.

-- What has been taken off this term by discounts, when it was fully
-- cleared, and the late fine fixed on that day.
ALTER TABLE "fee_instalments" ADD COLUMN "discount_amount" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "fee_instalments" ADD COLUMN "settled_on" TIMESTAMP(3);
ALTER TABLE "fee_instalments" ADD COLUMN "late_fine_amount" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "fee_instalments" ADD COLUMN "late_fine_waived" DECIMAL(12,2) NOT NULL DEFAULT 0;

ALTER TABLE "fee_adjustments" ADD COLUMN "discount_amount" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- A payment is for a term, a term's late fine, or an added fee.
ALTER TABLE "fee_payments" ALTER COLUMN "fee_instalment_id" DROP NOT NULL;
ALTER TABLE "fee_payments" ADD COLUMN "is_late_fine" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "fee_payments" ADD COLUMN "fee_adjustment_id" TEXT;
ALTER TABLE "fee_payments" ADD CONSTRAINT "fee_payments_fee_adjustment_id_fkey" FOREIGN KEY ("fee_adjustment_id") REFERENCES "fee_adjustments"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
CREATE INDEX "fee_payments_fee_adjustment_id_idx" ON "fee_payments"("fee_adjustment_id");

-- Which fee a discount reduces.
ALTER TABLE "fee_discounts" ADD COLUMN "year_id" TEXT;
ALTER TABLE "fee_discounts" ADD COLUMN "head" TEXT;
ALTER TABLE "fee_discounts" ADD COLUMN "fee_adjustment_id" TEXT;
ALTER TABLE "fee_discounts" ADD CONSTRAINT "fee_discounts_year_id_fkey" FOREIGN KEY ("year_id") REFERENCES "academic_years"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fee_discounts" ADD CONSTRAINT "fee_discounts_fee_adjustment_id_fkey" FOREIGN KEY ("fee_adjustment_id") REFERENCES "fee_adjustments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

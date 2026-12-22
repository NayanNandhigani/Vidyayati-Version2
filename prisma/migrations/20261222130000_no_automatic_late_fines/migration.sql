-- There are no automatic late fines (Nayan, 2026-12-22): a school that wants
-- to fine a student adds it by hand as a fee. This removes the four columns
-- the previous migration (20261222120000, same pull request) added for them.
-- They were never used: nothing in production has them, and every row in
-- the test database still holds the default.
ALTER TABLE "fee_instalments" DROP COLUMN "settled_on";
ALTER TABLE "fee_instalments" DROP COLUMN "late_fine_amount";
ALTER TABLE "fee_instalments" DROP COLUMN "late_fine_waived";
ALTER TABLE "fee_payments" DROP COLUMN "is_late_fine";

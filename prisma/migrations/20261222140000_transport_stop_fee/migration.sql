-- The bus fee is charged by stop, not by route (Nayan, 2026-12-22).
-- Every existing stop starts with its route's fee, so nobody's bill changes
-- until the school sets the stop's own fee. transport_routes.fee_amount is
-- kept but no longer read.
ALTER TABLE "transport_stops" ADD COLUMN "fee_amount" DECIMAL(10,2);
UPDATE "transport_stops" s SET "fee_amount" = r."fee_amount" FROM "transport_routes" r WHERE r."id" = s."route_id" AND r."fee_amount" IS NOT NULL;

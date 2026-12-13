-- A route now says which trip of its vehicle it is (Trip 1, Trip 2, ...).
-- Routes on the same vehicle and trip share that vehicle's seats; routes on
-- different trips each get the full seat count.
-- Additive only: one new column with a default, so every existing route
-- becomes Trip 1 (exactly today's behaviour, where all routes of a vehicle
-- share its seats). No data is changed or removed, and older code keeps
-- working against this schema because the column has a default.
ALTER TABLE "transport_routes" ADD COLUMN "trip_number" INTEGER NOT NULL DEFAULT 1;

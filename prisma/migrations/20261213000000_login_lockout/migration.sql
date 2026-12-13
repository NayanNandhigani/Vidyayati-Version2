-- Sign-in lockout after repeated wrong passwords.
-- Adds two columns to "users" only. Both have safe defaults (0 / NULL), so
-- no existing data changes and older code keeps working against this schema.
ALTER TABLE "users" ADD COLUMN "failed_login_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "users" ADD COLUMN "locked_until" TIMESTAMP(3);

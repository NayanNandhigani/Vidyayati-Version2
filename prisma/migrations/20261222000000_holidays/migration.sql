-- Holidays and weekly offs (Nayan, 2026-12-22). Additive only: one new
-- table, two enums and one nullable column on schools. Attendance rows are
-- not touched.
DO $$ BEGIN
  CREATE TYPE "HolidayDayType" AS ENUM ('FULL_DAY', 'HALF_DAY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "HolidayAppliesTo" AS ENUM ('ENTIRE_SCHOOL', 'STUDENTS', 'STAFF', 'CLASSES');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "weekly_offs" JSONB;

CREATE TABLE IF NOT EXISTS "holidays" (
    "id" TEXT NOT NULL,
    "school_id" TEXT NOT NULL,
    "campus_id" TEXT,
    "name" TEXT NOT NULL,
    "holiday_type" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "day_type" "HolidayDayType" NOT NULL DEFAULT 'FULL_DAY',
    "applies_to" "HolidayAppliesTo" NOT NULL DEFAULT 'ENTIRE_SCHOOL',
    "class_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "academic_year_id" TEXT,
    "non_working_day" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "cancelled_at" TIMESTAMP(3),
    CONSTRAINT "holidays_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "holidays_school_id_start_date_end_date_idx" ON "holidays"("school_id", "start_date", "end_date");
CREATE INDEX IF NOT EXISTS "holidays_academic_year_id_idx" ON "holidays"("academic_year_id");

DO $$ BEGIN
  ALTER TABLE "holidays" ADD CONSTRAINT "holidays_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "holidays" ADD CONSTRAINT "holidays_academic_year_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "holidays" ADD CONSTRAINT "holidays_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

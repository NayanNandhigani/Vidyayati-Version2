-- Access presets (Nayan, 2026-12-22): Super Admin names a set of module
-- accesses once, then grants one or more of them to each school's staff.
-- Additive only: three new tables. The old staff_permissions table is not
-- touched, but the app no longer reads it.
CREATE TABLE IF NOT EXISTS "access_presets" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "access_presets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "access_presets_name_key" ON "access_presets"("name");

CREATE TABLE IF NOT EXISTS "access_preset_modules" (
    "id" TEXT NOT NULL,
    "preset_id" TEXT NOT NULL,
    "module_name" TEXT NOT NULL,
    "access_level" "AccessLevel" NOT NULL,
    CONSTRAINT "access_preset_modules_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "access_preset_modules_preset_id_module_name_key" ON "access_preset_modules"("preset_id", "module_name");

CREATE TABLE IF NOT EXISTS "staff_access_grants" (
    "id" TEXT NOT NULL,
    "school_id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "preset_id" TEXT NOT NULL,
    "class_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "staff_access_grants_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "staff_access_grants_staff_id_preset_id_key" ON "staff_access_grants"("staff_id", "preset_id");
CREATE INDEX IF NOT EXISTS "staff_access_grants_school_id_idx" ON "staff_access_grants"("school_id");
CREATE INDEX IF NOT EXISTS "staff_access_grants_preset_id_idx" ON "staff_access_grants"("preset_id");

DO $$ BEGIN
  ALTER TABLE "access_preset_modules" ADD CONSTRAINT "access_preset_modules_preset_id_fkey" FOREIGN KEY ("preset_id") REFERENCES "access_presets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "staff_access_grants" ADD CONSTRAINT "staff_access_grants_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "staff_access_grants" ADD CONSTRAINT "staff_access_grants_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "staff_access_grants" ADD CONSTRAINT "staff_access_grants_preset_id_fkey" FOREIGN KEY ("preset_id") REFERENCES "access_presets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

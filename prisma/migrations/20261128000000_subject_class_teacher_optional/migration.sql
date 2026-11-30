-- A subject can now be assigned to a class without a teacher yet.
-- Relaxes one NOT NULL constraint only: no data is changed, no column or
-- table is added or dropped, and the foreign key (ON DELETE RESTRICT) stays
-- as it is. Older code keeps working against this schema.
ALTER TABLE "class_subject_teachers" ALTER COLUMN "staff_id" DROP NOT NULL;

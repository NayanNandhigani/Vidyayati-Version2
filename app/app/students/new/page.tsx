import { getScopedDb } from "@/lib/tenant-db";
import { requireAnyClassAccess } from "@/lib/permissions";
import NewStudentForm from "./NewStudentForm";
import { todayIST } from "@/lib/ist";

export default async function NewStudentPage() {
  // Staff can enrol only into classes they may edit; checked again in createStudent().
  const sdb = await getScopedDb();
  const permittedClassIds = await requireAnyClassAccess("Students", "EDIT");
  const classesRaw = await sdb.class.findMany({ orderBy: [{ grade: "asc" }, { section: "asc" }] });
  const classes = permittedClassIds === "ALL" ? classesRaw : classesRaw.filter((c) => permittedClassIds.has(c.id));

  return (
    <div style={{ padding: "26px 34px" }}>
      <div className="disp" style={{ fontSize: 21, marginBottom: 4 }}>
        Add Student
      </div>
      <p style={{ color: "var(--muted)", fontSize: 13.5, marginTop: 0, marginBottom: 22 }}>Enrol a new student into a class.</p>
      <div className="card" style={{ padding: 24 }}>
        {classes.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--muted)" }}>Add a class first (Academic Management → Classes &amp; Sections), then you can enrol students into it.</p>
        ) : (
          <NewStudentForm classes={classes.map((c) => ({ id: c.id, grade: c.grade, section: c.section }))} today={todayIST()} />
        )}
      </div>
    </div>
  );
}

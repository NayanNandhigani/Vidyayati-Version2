import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { auth } from "@/auth";
import { getMonthlyRegister, isMonth, type MonthlyRegister } from "@/lib/attendance-register";
import { getScopedDb } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import { REPORT_KEYS, REPORT_TITLES, getReportData, type ReportData, type ReportKey } from "@/lib/reports";

function registerSheet(r: MonthlyRegister): ReportData {
  return {
    columns: ["Student", ...r.summary.days.map((d) => String(Number(d.date.slice(8)))), "Present", "Absent", "Half day", "Attendance %"],
    rows: [
      ...r.students.map((s) => [s.name, ...s.cells, s.counts.PRESENT, s.counts.ABSENT, s.counts.HALF_DAY, s.percent]),
      [],
      ["Total days", r.summary.total],
      ["Weekly offs (WO)", r.summary.weeklyOffs],
      ["School holidays (HL)", r.summary.holidays],
      ["Working days", r.summary.working],
    ],
  };
}

export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  try {
    await requireModuleAccess("Reports", "VIEW");
  } catch {
    return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  }

  const { key } = await params;
  if (!REPORT_KEYS.includes(key as ReportKey)) {
    return NextResponse.json({ error: "Unknown report." }, { status: 404 });
  }
  const reportKey = key as ReportKey;

  const sdb = await getScopedDb();
  const session = await auth();
  const schoolId = session!.user.schoolId!;
  const query = new URL(req.url).searchParams;
  const classId = query.get("classId");
  const month = query.get("month");
  let data: ReportData;
  let fileName = `${reportKey}-report`;
  if (reportKey === "attendance" && classId && isMonth(month)) {
    const register = await getMonthlyRegister(sdb, schoolId, classId, month);
    if (!register) return NextResponse.json({ error: "Unknown class." }, { status: 404 });
    data = registerSheet(register);
    fileName = `attendance-${register.className.replace(/[^A-Za-z0-9]+/g, "-")}-${month}`;
  } else data = await getReportData(reportKey, sdb, schoolId);
  const { columns, rows } = data;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(REPORT_TITLES[reportKey].slice(0, 31));
  sheet.columns = columns.map((c) => ({ header: c, key: c, width: /^\d+$/.test(c) ? 5 : Math.max(14, c.length + 4) }));
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) sheet.addRow(row);

  const buffer = await workbook.xlsx.writeBuffer();

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileName}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}

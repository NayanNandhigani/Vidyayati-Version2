import type { Prisma } from "@prisma/client";

/** Which published notices a parent may read: all parents, their children's classes, or their own child. */
export function parentNoticeWhere(children: { studentId: string; classId: string }[]): Prisma.AnnouncementWhereInput {
  return {
    approvalStatus: "APPROVED",
    withdrawnAt: null,
    OR: [
      { audienceType: "ALL_PARENTS" },
      { audienceType: "SPECIFIC_CLASS", audienceTarget: { in: [...new Set(children.map((c) => c.classId))] } },
      { audienceType: "SPECIFIC_STUDENT", audienceTarget: { in: children.map((c) => c.studentId) } },
    ],
  };
}

export const STAFF_NOTICE_WHERE = { approvalStatus: "APPROVED", withdrawnAt: null, audienceType: "ALL_STAFF" } satisfies Prisma.AnnouncementWhereInput;

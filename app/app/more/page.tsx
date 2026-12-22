import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { menuFor } from "@/components/sidebar-config";
import { getSchoolDisabledModules } from "@/lib/permissions";
import { HomeTitle, LinkCard } from "../dashboard/HomeParts";
import styles from "../dashboard/home.module.css";

/** Parents: the pages they need now and then, kept out of the main menu. */
export default async function MorePage() {
  const session = await auth();
  if (session!.user.role !== "PARENT") redirect("/app/dashboard");
  const disabled = new Set(await getSchoolDisabledModules(session!.user.schoolId!));
  const more = menuFor("PARENT", disabled, null).flatMap((g) => g.items).find((i) => i.hub === "/app/more");
  if (!more) redirect("/app/dashboard");

  return (
    <div className={`${styles.page} ${styles.narrow}`}>
      <HomeTitle title="More">Things you need now and then</HomeTitle>
      <div className={styles.stack}>
        {more.pages.map((p) => (
          <LinkCard key={p.href} value={p.label} href={p.href} />
        ))}
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { HomeTitle, LinkCard } from "./HomeParts";
import styles from "./home.module.css";

export type ChildCard = { label: string; value: string; note?: string; href: string };
type Child = { id: string; name: string; className: string; cards: ChildCard[] };

/** One child at a time; a parent with several children switches between them at the top. */
export default function ChildHome({ kids }: { kids: Child[] }) {
  const [id, setId] = useState(kids[0]!.id);
  const kid = kids.find((k) => k.id === id) ?? kids[0]!;
  return (
    <>
      {kids.length > 1 && (
        <div role="group" aria-label="Choose a child" className={styles.kids}>
          {kids.map((k) => (
            <button key={k.id} type="button" className={styles.kid} aria-pressed={k.id === kid.id} onClick={() => setId(k.id)}>
              {k.name}
            </button>
          ))}
        </div>
      )}
      <HomeTitle title={kid.name}>{kid.className}</HomeTitle>
      <div className={styles.stack}>
        {kid.cards.map((c) => (
          <LinkCard key={c.label} {...c} />
        ))}
      </div>
    </>
  );
}

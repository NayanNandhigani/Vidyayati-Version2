import { formatINR } from "@/lib/format";

/** The rupee price of every instalment: one column per term, one row per class or bus route. A row with no prices shows its note instead. */
export default function InstalmentPriceTable({ terms, rows, note }: { terms: string[]; rows: { key: string; name: string; prices: number[] | null; missing?: string }[]; note?: string }) {
  const cell = { padding: "6px 10px", textAlign: "right", whiteSpace: "nowrap" } as const;
  const nameCell = { padding: "6px 10px", textAlign: "left" } as const;
  return (
    <div style={{ marginTop: 10, overflowX: "auto", background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead>
          <tr style={{ color: "var(--muted)" }}>
            <th style={{ ...nameCell, fontWeight: 600 }}>Instalment price</th>
            {terms.map((t, i) => (
              <th key={i} style={{ ...cell, fontWeight: 600 }}>
                {t || "Unnamed term"}
              </th>
            ))}
            <th style={{ ...cell, fontWeight: 600 }}>Year total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} style={{ borderTop: "1px solid var(--line)" }}>
              <td style={nameCell}>{r.name}</td>
              {r.prices ? (
                <>
                  {r.prices.map((p, i) => (
                    <td key={i} className="mono" style={{ ...cell, fontWeight: 700 }}>
                      {formatINR(p)}
                    </td>
                  ))}
                  <td className="mono" style={cell}>
                    {formatINR(r.prices.reduce((s, p) => s + p, 0))}
                  </td>
                </>
              ) : (
                <td colSpan={terms.length + 1} style={{ ...cell, whiteSpace: "normal", color: "var(--warn)", fontWeight: 600 }}>
                  {r.missing}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {note && <div style={{ padding: "0 10px 8px", fontSize: 10.5, color: "var(--faint)" }}>{note}</div>}
    </div>
  );
}

"use client";

export default function PrintIdCardButton() {
  return (
    <button type="button" onClick={() => window.print()} style={{ background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 8, padding: "9px 18px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
      Print ID card
    </button>
  );
}

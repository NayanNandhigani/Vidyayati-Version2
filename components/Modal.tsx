"use client";

import { useEffect, type ReactNode } from "react";

// A simple popup: dark backdrop, a card in the middle, closes on ×, Escape
// or a click on the backdrop. The body scrolls when it is taller than the
// screen.
export default function Modal({ title, subtitle, onClose, width = 460, children }: { title: string; subtitle?: string; onClose: () => void; width?: number; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="card"
        style={{ width, maxWidth: "100%", maxHeight: "calc(100dvh - 32px)", padding: 22, display: "flex", flexDirection: "column", gap: 4, overflow: "hidden", boxSizing: "border-box" }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flex: "none" }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>{title}</div>
            {subtitle && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{subtitle}</div>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: "none", border: "none", cursor: "pointer", fontSize: 18, lineHeight: 1, color: "var(--muted)", padding: 2 }}>
            ×
          </button>
        </div>
        <div style={{ overflowY: "auto", flex: 1, minHeight: 0, marginTop: 10 }}>{children}</div>
      </div>
    </div>
  );
}

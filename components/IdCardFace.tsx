import type { CSSProperties } from "react";
import type { IdCardElementType, IdCardOrientation } from "@prisma/client";
import { CARD_SIZE, renderIdCardText } from "@/lib/id-cards";

// How an ID card looks: shared by the Super Admin template editor and the
// school's print page, so a printed card always matches its design.

export type IdCardElementData = {
  id: string;
  type: IdCardElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string | null;
  imagePath: string | null;
  fontSize: number | null;
  fontFamily: string | null;
  fontWeight: number | null;
  italic: boolean;
  textAlign: string | null;
  color: string | null;
  backgroundColor: string | null;
  shapeKind: string | null;
  borderColor: string | null;
  borderWidth: number | null;
  borderRadius: number | null;
};

function assetUrl(path: string) {
  return `/api/id-card-assets/${path}`;
}

/** Everything on a card except text, which the editor makes editable. */
export function IdCardFigure({ element, mergeCtx, photoUrl }: { element: IdCardElementData; mergeCtx: Record<string, string>; photoUrl: string | null }) {
  return (
    <>
      {element.type === "IMAGE" &&
        (element.imagePath ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={assetUrl(element.imagePath)} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "contain", pointerEvents: "none" }} />
        ) : (
          <div style={{ width: "100%", height: "100%", background: "rgba(255,255,255,.5)", border: "1px dashed var(--line)", borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, color: "var(--muted)" }}>
            Image
          </div>
        ))}

      {element.type === "PHOTO" && (
        <div
          style={{
            width: "100%",
            height: "100%",
            background: element.backgroundColor ?? "#e2e8f0",
            border: element.borderWidth ? `${element.borderWidth}px solid ${element.borderColor ?? "#94765a"}` : "1px solid rgba(0,0,0,0.1)",
            borderRadius: element.shapeKind === "circle" ? "50%" : element.borderRadius ?? 8,
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "cover", pointerEvents: "none" }} />
          ) : (
            <span style={{ fontSize: 10, color: "var(--muted)" }}>Photo</span>
          )}
        </div>
      )}

      {element.type === "SHAPE" && (
        <div
          style={{
            width: "100%",
            height: "100%",
            background: element.backgroundColor ?? "#e08a2c",
            border: element.borderWidth ? `${element.borderWidth}px solid ${element.borderColor ?? "#e08a2c"}` : "none",
            borderRadius: element.shapeKind === "circle" ? "50%" : element.borderRadius ?? 8,
          }}
        />
      )}

      {element.type === "BARCODE" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/qrcode?data=${encodeURIComponent(renderIdCardText(element.text || "{{admissionNo}}", mergeCtx))}`}
          alt=""
          draggable={false}
          style={{ width: "100%", height: "100%", objectFit: "contain", pointerEvents: "none", background: "#fff", borderRadius: 4 }}
        />
      )}
    </>
  );
}

export function idCardTextStyle(element: IdCardElementData): CSSProperties {
  return {
    width: "100%",
    height: "100%",
    fontSize: element.fontSize ?? 12,
    color: element.color ?? "var(--ink)",
    background: element.backgroundColor || "transparent",
    fontFamily: element.fontFamily || "inherit",
    fontWeight: element.fontWeight ?? 400,
    fontStyle: element.italic ? "italic" : "normal",
    textAlign: (element.textAlign as CSSProperties["textAlign"]) ?? "left",
    outline: "none",
    overflow: "hidden",
    padding: element.backgroundColor ? 3 : 0,
    boxSizing: "border-box",
    borderRadius: 4,
    whiteSpace: "pre-wrap",
  };
}

/** A finished, read-only card for one person. */
export default function IdCardFace({
  orientation,
  backgroundColor,
  elements,
  mergeCtx,
  photoPath,
}: {
  orientation: IdCardOrientation;
  backgroundColor: string | null;
  elements: IdCardElementData[];
  mergeCtx: Record<string, string>;
  photoPath: string | null;
}) {
  const size = CARD_SIZE[orientation];
  return (
    <div
      id="id-card-printable"
      style={{ position: "relative", flex: "none", width: size.width, height: size.height, background: backgroundColor ?? "#e08a2c", borderRadius: 14, boxShadow: "0 0 0 1px var(--line), 0 12px 40px rgba(0,0,0,0.12)", overflow: "hidden" }}
    >
      {elements.map((el) => (
        <div key={el.id} style={{ position: "absolute", left: el.x, top: el.y, width: el.width, height: el.height }}>
          <IdCardFigure element={el} mergeCtx={mergeCtx} photoUrl={photoPath ? assetUrl(photoPath) : null} />
          {el.type === "TEXT" && <div style={idCardTextStyle(el)}>{renderIdCardText(el.text ?? "", mergeCtx)}</div>}
        </div>
      ))}
    </div>
  );
}

/** Prints only the card, with its colours. */
export function IdCardPrintStyle() {
  return (
    <style>{`
      @media print {
        body * { visibility: hidden; }
        #id-card-printable, #id-card-printable * { visibility: visible; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        #id-card-printable { position: fixed !important; top: 20px; left: 20px; box-shadow: none !important; }
      }
    `}</style>
  );
}

import type { CSSProperties } from "react";
import { create } from "qrcode";
import moments from "@/features/owner/moments.module.css";

/** Drawn in the text colour with the plain border that scanners need around a code. A new code assembles corner to corner. */
export function TableQr({ url, label, isNew }: { url: string; label?: string; isNew?: boolean }) {
  const { modules } = create(url);
  const { size } = modules;
  const lines = Array.from({ length: isNew ? size * 2 - 1 : 1 }, () => "");
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      if (modules.get(row, column)) lines[isNew ? row + column : 0] += `M${column} ${row}h1v1h-1z`;
    }
  }
  return (
    <div role={label ? "img" : undefined} aria-label={label && `QR code for ${label}`} aria-hidden={label ? undefined : true}>
      <svg className={isNew ? moments.assembling : undefined} viewBox={`-4 -4 ${size + 8} ${size + 8}`} width="100%" shapeRendering="crispEdges" aria-hidden="true">
        {lines.map((path, index) => path && <path key={index} d={path} fill="currentColor" style={isNew ? { "--i": index / lines.length } as CSSProperties : undefined} />)}
      </svg>
    </div>
  );
}

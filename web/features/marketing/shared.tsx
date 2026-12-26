"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import "./marketing.css";
export type Brand = {
  title: string;
  colour: string;
  logo: string;
  review: string;
  reward: string;
  sms_header: string;
  wa_header: string;
};
export function Card({
  brand,
  name,
  points,
  member,
}: {
  brand: Brand;
  name: string;
  points: number;
  member: string;
}) {
  return (
    <div className="club-card" style={{ backgroundColor: brand.colour }}>
      <div className="club-line">
        {brand.logo ? (
          <span
            role="img"
            aria-label="Café logo"
            className="club-logo"
            style={{ backgroundImage: "url(" + brand.logo + ")" }}
          />
        ) : (
          <span className="club-logo">{name.slice(0, 1)}</span>
        )}
        <strong>{name}</strong>
      </div>
      <h3>{brand.title}</h3>
      <div className="club-line">
        <span>{member}</span>
        <b>{points.toLocaleString("en-IN")} pts</b>
      </div>
    </div>
  );
}
export function Share({ url }: { url: string }) {
  const [message, set] = useState("");
  return (
    <div className="club-share">
      <input
        aria-label="Share link"
        readOnly
        value={url}
        onFocus={(e) => e.target.select()}
      />
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            set("Copied");
          } catch {
            set("Select the link and copy it");
          }
        }}
      >
        {message === "Copied" ? <Check size={16} /> : <Copy size={16} />}
        {message || "Copy"}
      </button>
    </div>
  );
}

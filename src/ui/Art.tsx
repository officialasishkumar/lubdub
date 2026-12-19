import type { CSSProperties } from "react";

/** Places one of the design's illustrations. The markup is our own, shipped with the app. */
export function Art({ html, style, className, label }: { html: string; style?: CSSProperties; className?: string; label?: string }) {
  return <span className={className} style={{ display: "inline-flex", ...style }} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} dangerouslySetInnerHTML={{ __html: html }} />;
}

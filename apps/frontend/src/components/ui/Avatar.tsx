import type { ReactNode } from "react";
import "./Avatar.css";

export type AvatarSize = "xs" | "sm" | "md" | "lg";

/** Tone 0–3 cycles through groups by id; "profile" is reserved for the user. */
export type AvatarTone = 0 | 1 | 2 | 3 | "profile";

/** Pick a stable tone for a group from its id. */
export function groupTone(groupId: number): AvatarTone {
  return ((groupId - 1) % 4) as AvatarTone;
}

export default function Avatar({
  size = "md",
  tone,
  children,
}: {
  size?: AvatarSize;
  tone?: AvatarTone;
  children: ReactNode;
}) {
  return <span className={`avatar avatar--${size} ${tone === undefined ? "" : `avatar--tone-${tone}`}`.trim()}>{children}</span>;
}

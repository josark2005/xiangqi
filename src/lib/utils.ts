export type ClassValue = string | number | null | false | undefined | ClassValue[];

function flatten(value: ClassValue, out: string[]): void {
  if (!value && value !== 0) return;
  if (Array.isArray(value)) {
    for (const v of value) flatten(v, out);
  } else {
    out.push(String(value));
  }
}

/** Minimal class-name joiner (shadcn-compatible `cn`). */
export function cn(...values: ClassValue[]): string {
  const out: string[] = [];
  for (const v of values) flatten(v, out);
  return out.join(" ");
}

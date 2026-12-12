// Re-export the shared implementation from the `cn` package (clsx + tailwind-merge)
// instead of keeping a second, naive joiner. shadcn-vue components already import
// `cn` from "cn", and components.json points generated code at @/lib/utils, so both
// paths now resolve to exactly the same behavior.
export { cn, type ClassValue } from "cn";

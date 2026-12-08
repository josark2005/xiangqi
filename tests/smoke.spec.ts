import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("smoke", () => {
  it("joins class names", () => {
    expect(cn("a", false, ["b", null], "c")).toBe("a b c");
  });
});

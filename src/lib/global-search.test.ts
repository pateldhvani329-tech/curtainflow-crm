import { describe, expect, it } from "vitest";
import { searchPattern } from "./global-search";

describe("global search", () => {
  it("needs at least 2 characters", () => {
    expect(searchPattern("a")).toBeNull();
    expect(searchPattern("  ")).toBeNull();
    expect(searchPattern("jo")).toBe("%jo%");
  });

  it("strips characters that would break the search filter", () => {
    expect(searchPattern("smith, (john)%")).toBe("%smith john%");
  });

  it("handles multiple continuous punctuation and whitespace", () => {
    expect(searchPattern("  roller   (blinds)%,  ")).toBe("%roller blinds%");
  });

  it("returns null when input consists solely of stripped punctuation", () => {
    expect(searchPattern("(,%*\\')")).toBeNull();
  });
});

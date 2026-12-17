import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("Ask PayAI's mascot", () => {
  const mascot = read("../components/ask/AskMascot.tsx");
  const css = read("../app/globals.css");

  it("is the PayAI notch mark, not a stock glyph", () => {
    expect(mascot).toMatch(/A11 11 0 1 1/);
    expect(mascot).not.toMatch(/lucide-react|Sparkles/);
    expect(read("../components/ask/AskEmptyState.tsx")).toMatch(/<AskMascot /);
  });

  it("stops moving under reduced motion", () => {
    const reduced = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
    for (const cls of [".ask-mz-shadow", ".ask-mz-disc", ".ask-mz-slice", ".ask-rise"]) {
      expect(reduced).toContain(cls);
    }
  });

  it("seats the slice once the person starts typing", () => {
    expect(css).toMatch(/\.ask-typing \.ask-mz \.ask-mz-slice \{ animation: none; transform: translate\(0, 0\); \}/);
    expect(read("../app/dashboard/ask/page.tsx")).toMatch(/ask-typing/);
  });

  it("the Ask PayAI page uses the framed composer; the command bar keeps the plain one", () => {
    expect(read("../app/dashboard/ask/page.tsx")).toMatch(/<ChatComposer framed /);
    expect(read("../components/dashboard/CommandBar.tsx")).not.toMatch(/<ChatComposer framed/);
  });
});

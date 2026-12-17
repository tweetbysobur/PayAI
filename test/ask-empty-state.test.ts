import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("Ask PayAI's empty state", () => {
  const css = read("../app/globals.css");

  it("shows the plain PayAI logo, not a mascot or a stock glyph", () => {
    const empty = read("../components/ask/AskEmptyState.tsx");
    expect(empty).toMatch(/import \{ Logo \} from "@\/components\/Logo"/);
    expect(empty).toMatch(/<Logo /);
    expect(empty).not.toMatch(/AskMascot|lucide-react.*Sparkles/);
  });

  it("stops moving under reduced motion", () => {
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)", css.indexOf("@keyframes ask-rise")));
    expect(reduced).toContain(".ask-rise");
    expect(css).not.toMatch(/ask-mz/);
  });

  it("the Ask PayAI page uses the framed composer; the command bar keeps the plain one", () => {
    expect(read("../app/dashboard/ask/page.tsx")).toMatch(/<ChatComposer framed /);
    expect(read("../components/dashboard/CommandBar.tsx")).not.toMatch(/<ChatComposer framed/);
  });
});

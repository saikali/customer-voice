import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlainMarkdown } from "@/components/PlainMarkdown";

const html = (text: string) => renderToStaticMarkup(<PlainMarkdown text={text} />);

describe("PlainMarkdown", () => {
  it("splits a lead-in line from the bullets that follow it", () => {
    expect(html("Why:\n- one\n- two")).toBe("<p>Why:</p><ul><li>one</li><li>two</li></ul>");
  });

  it("nests indented bullets under the item above", () => {
    expect(html("- a\n  - b")).toBe("<ul><li>a<ul><li>b</li></ul></li></ul>");
  });

  it("renders bold and never injects HTML", () => {
    expect(html("**Fix** <script>x</script>")).toBe("<p><strong>Fix</strong> &lt;script&gt;x&lt;/script&gt;</p>");
  });
});

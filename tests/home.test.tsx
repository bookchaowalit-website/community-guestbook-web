import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({ Geist: () => ({ variable: "font-geist" }) }));
import Home from "@/app/page";
import RootLayout, { metadata } from "@/app/layout";

describe("home page", () => {
  it("renders the empty register on the App shell with the local-only notice and the entry limit", () => {
    const html = renderToString(<Home />);
    expect(html).toContain("<h1>Guestbook</h1>");
    expect(html).toContain("Sign the book");
    expect(html).toContain("No entries yet");
    expect(html).toContain("Press Sign the book to leave the first note.");
    expect(html).not.toContain("left-hand page");
    expect(html).toContain("nothing leaves this tab");
    expect(html).toContain("newest 40 kept");
    expect(html).toContain('href="https://bookchaowalit.com/"');
    expect(html).toContain('href="#main"');
  });

  it("puts the font variable on <html> and the site's own domain in metadata", () => {
    const html = renderToString(<RootLayout><p>child</p></RootLayout>);
    expect(html).toMatch(/<html lang="en" class="[^"]+"/);
    expect(String(metadata.metadataBase)).toBe("https://guestbook.bookchaowalit.com/");
  });
});

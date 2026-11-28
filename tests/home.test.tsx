import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({ Geist: () => ({ variable: "font-geist" }) }));
import Home from "@/app/page";
import RootLayout from "@/app/layout";

describe("home page", () => {
  it("renders the empty register on the App shell with the local-only notice and the entry limit", () => {
    const html = renderToString(<Home />);
    expect(html).toContain("<h1>Guestbook</h1>");
    expect(html).toContain("Sign the book");
    expect(html).toContain("No entries yet");
    expect(html).toContain("Press Sign the book to leave the first note.");
    expect(html).not.toContain("left-hand page");
    expect(html).toContain("entries are not sent anywhere");
    expect(html).toContain("newest 40 kept");
    expect(html).toContain('href="https://bookchaowalit.com/"');
    expect(html).toContain('href="#main"');
  });

  it("puts the font variable on <html>", () => {
    const html = renderToString(<RootLayout><p>child</p></RootLayout>);
    expect(html).toMatch(/<html lang="en" class="[^"]+"/);
  });
});

describe("metadataBase", () => {
  // SITE_URL is read when lib/site loads, so set the env first and import the layout fresh.
  async function metadataBaseWith(siteUrl: string | undefined) {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", siteUrl as string);
    try {
      const { metadata } = await import("@/app/layout");
      return String(metadata.metadataBase);
    } finally {
      vi.unstubAllEnvs();
    }
  }
  it("falls back to the site's own domain when NEXT_PUBLIC_SITE_URL is unset", async () => {
    expect(await metadataBaseWith(undefined)).toBe("https://guestbook.bookchaowalit.com/");
    expect(await metadataBaseWith("")).toBe("https://guestbook.bookchaowalit.com/");
  });
  it("uses NEXT_PUBLIC_SITE_URL when a deployment sets it", async () => {
    expect(await metadataBaseWith("https://preview.example.com")).toBe("https://preview.example.com/");
  });
});

import type { Metadata, Viewport } from "next";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import { ui } from "@/lib/i18n";

export const metadata: Metadata = {
  ...ui.en.meta,
  applicationName: "JDDD Architecture",
  authors: [{ name: "khkim6040", url: "https://github.com/khkim6040" }],
  openGraph: { title: "JDDD Architecture", description: ui.en.meta.description, type: "website" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8fa" },
    { media: "(prefers-color-scheme: dark)", color: "#07090d" },
  ],
};

// Runs before paint so the first frame already has the right theme.
const themeScript = `
(function () {
  try {
    var stored = localStorage.getItem("jddd-theme");
    var dark = stored ? stored === "dark" : true;
    document.documentElement.classList.toggle("dark", dark);
  } catch (e) {
    document.documentElement.classList.add("dark");
  }
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

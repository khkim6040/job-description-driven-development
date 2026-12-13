import type { Metadata, Viewport } from "next";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "JDDD Architecture — Job-Description-Driven Development",
  description:
    "공고(JD)의 문제를 실제 아키텍처와 실험으로 증명하는 백엔드 포트폴리오. 당근 ML Data Platform 데모의 토폴로지·트레이드오프·실측 결과.",
  applicationName: "JDDD Architecture",
  authors: [{ name: "khkim6040", url: "https://github.com/khkim6040" }],
  openGraph: {
    title: "JDDD Architecture",
    description:
      "JD의 문제를 실제 아키텍처와 실험으로 증명하는 백엔드 포트폴리오 — karrot/ml-data-platform",
    type: "website",
  },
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
    <html lang="ko" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

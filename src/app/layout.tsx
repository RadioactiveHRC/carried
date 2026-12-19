import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Carried — see who actually carried the group project",
  description:
    "Fair, evidence-based contribution reports for group projects, built from Google Docs revision history.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}

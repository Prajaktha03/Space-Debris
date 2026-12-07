import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OrbitGuard | Space Debris Conjunction Monitor",
  description:
    "Explore orbital objects and estimate close approaches using the supplied two-line element catalog.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

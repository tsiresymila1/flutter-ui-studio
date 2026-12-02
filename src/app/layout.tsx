import type { Metadata } from "next";
import "material-icons/iconfont/material-icons.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Flutter UI Studio",
  description: "A visual-first Flutter interface builder.",
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

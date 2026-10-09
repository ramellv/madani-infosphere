import type { Metadata } from "next";
import { Sora, Open_Sans } from "next/font/google";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

const sora = Sora({
  variable: "--font-sora",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const openSans = Open_Sans({
  variable: "--font-open-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Madani Infosphere",
  description:
    "Enterprise Content Management & Knowledge Management System — Yayasan Madani Berkelanjutan",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${sora.variable} ${openSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans bg-canvas text-text-primary">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}

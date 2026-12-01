import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { PRODUCT_NAME } from "@/lib/brand";

const body = Inter({ variable: "--font-body", subsets: ["latin"] });
const head = Space_Grotesk({ variable: "--font-head", subsets: ["latin"] });


export const metadata: Metadata = {
  title: PRODUCT_NAME,
  description: "Your real estate business, run every day.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${body.variable} ${head.variable}`}>
      <body>{children}</body>
    </html>
  );
}

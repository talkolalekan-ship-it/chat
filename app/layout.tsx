import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Chat", description: "Private, simple messaging" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
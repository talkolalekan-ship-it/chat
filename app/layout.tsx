import type { Metadata } from "next";
import "./globals.css";
import "./chat-refresh.css";
export const metadata: Metadata = { title: "Chat", description: "Private, simple messaging", manifest: "/manifest.webmanifest", appleWebApp: { capable: true, title: "Chat", statusBarStyle: "default" } };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
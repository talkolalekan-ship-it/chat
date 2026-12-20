import type { Metadata } from "next";
import "./globals.css";
import "./chat-refresh.css";
export const metadata: Metadata = { title: "Chat73", description: "Messages, groups and calls on the web", manifest: "/manifest.webmanifest", appleWebApp: { capable: true, title: "Chat73", statusBarStyle: "default" } };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
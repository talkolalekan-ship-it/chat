import type { Metadata, Viewport } from "next";
import PwaInstall from "@/components/pwa-install";
import "./globals.css";
import "./chat-refresh.css";
import "../components/chat-accessibility.css";
export const metadata: Metadata = { title: "Chat73", description: "Messages, groups and calls on the web", manifest: "/manifest.webmanifest", icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" }, appleWebApp: { capable: true, title: "Chat73", statusBarStyle: "default" } };
export const viewport: Viewport = {themeColor:"#102d26",interactiveWidget:"resizes-content"};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}<PwaInstall /></body></html>;
}

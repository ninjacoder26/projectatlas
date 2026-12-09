import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./theme.css";
import "./refresh.css";
import "./play.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: "Atlas One — Project Atlas",
    template: "%s — Atlas One",
  },
  description:
    "The community platform for Project Atlas: announcements, events, tournaments, hackathons and the workshop.",
};

export const viewport: Viewport = {
  themeColor: "#17191D",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

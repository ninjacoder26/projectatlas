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
      <head>
        {/* Every avatar comes from Discord's CDN. Opening the connection while
            the HTML is still arriving saves a lookup and a handshake on the
            first load. No request is made by the hint itself. */}
        <link rel="preconnect" href="https://cdn.discordapp.com" />
        <link rel="dns-prefetch" href="https://cdn.discordapp.com" />
      </head>
      <body>{children}</body>
    </html>
  );
}

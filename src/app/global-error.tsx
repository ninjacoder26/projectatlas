"use client";

/**
 * Last-resort boundary: the root layout itself failed, so no stylesheet or
 * font is guaranteed. Styles are inline on purpose.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#17191D",
          color: "#F3F3F0",
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Helvetica, Arial, sans-serif',
          padding: "32px",
        }}
      >
        <main style={{ maxWidth: 480 }}>
          <p
            style={{
              margin: 0,
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              fontSize: 11,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "#9399A3",
            }}
          >
            Atlas One
          </p>
          <h1 style={{ margin: "14px 0 0", fontSize: 28, letterSpacing: "-0.03em" }}>
            The site could not start this page.
          </h1>
          <p style={{ margin: "12px 0 0", color: "#B3B8C0", lineHeight: 1.6 }}>
            Reload the page. If it keeps failing, the deployment needs attention.
          </p>
          <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
            <button
              type="button"
              onClick={reset}
              style={{
                height: 36,
                padding: "0 14px",
                borderRadius: 6,
                border: "1px solid #426CCB",
                background: "#426CCB",
                color: "#F3F3F0",
                fontSize: 13,
                fontWeight: 550,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
            <a
              href="/"
              style={{
                height: 36,
                display: "inline-flex",
                alignItems: "center",
                padding: "0 14px",
                borderRadius: 6,
                border: "1px solid rgba(243,243,240,0.17)",
                background: "#292D34",
                color: "#F3F3F0",
                fontSize: 13,
              }}
            >
              Home
            </a>
          </div>
          {error.digest ? (
            <p
              style={{
                marginTop: 22,
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                fontSize: 11,
                color: "#787F8A",
              }}
            >
              Reference {error.digest}
            </p>
          ) : null}
        </main>
      </body>
    </html>
  );
}

import Link from "next/link";

export default function NotFound() {
  return (
    <div className="shell" style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: "48px 24px" }}>
      <div style={{ maxWidth: 420 }}>
        <div className="eyebrow">404</div>
        <h1 style={{ marginTop: 12, fontSize: "1.75rem" }}>That page is not here.</h1>
        <p className="dim" style={{ marginTop: 12 }}>
          The link may be old, or the content may have been archived. Dispatch, events and the
          workshop are the best places to look.
        </p>
        <div className="cluster" style={{ marginTop: 24 }}>
          <Link className="btn btn-primary" href="/">
            Atlas One home
          </Link>
          <Link className="btn" href="/dispatch">
            Atlas Dispatch
          </Link>
        </div>
      </div>
    </div>
  );
}

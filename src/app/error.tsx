"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="site-frame">
      <main className="site-main">
        <div className="shell page narrow">
          <div className="page-head">
            <div>
              <div className="eyebrow">Something went wrong</div>
              <h1 style={{ marginTop: 10 }}>Atlas One hit a snag.</h1>
            </div>
          </div>
          <p className="lede" style={{ marginTop: 0 }}>
            The page could not be loaded. This is usually a short database problem — try again in a
            moment.
          </p>
          <div className="cluster" style={{ marginTop: 24 }}>
            <button type="button" className="btn btn-primary" onClick={reset}>
              Try again
            </button>
            <Link className="btn" href="/">
              Back to the home page
            </Link>
          </div>
          <p className="hint" style={{ marginTop: 22 }}>
            Setting Atlas One up for the first time? Check that <span className="mono">SUPABASE_DB_URL</span>{" "}
            is set and <span className="mono">bun run db:migrate</span> has been run.
          </p>
          {error.digest ? (
            <p className="hint mono" style={{ marginTop: 8 }}>
              Reference: {error.digest}
            </p>
          ) : null}
        </div>
      </main>
    </div>
  );
}

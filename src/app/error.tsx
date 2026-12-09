"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ErrorFrame } from "@/components/error-frame";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <ErrorFrame
      code="500"
      label="Server error"
      title="This page did not load."
      text="Something failed on our side while building the page. Your account and data are unchanged. Try the page again, or start from the home page."
      note={error.digest ? `Reference ${error.digest}` : undefined}
      actions={
        <>
          <button
            type="button"
            className="btn btn-primary"
            aria-busy={retrying || undefined}
            onClick={() => {
              setRetrying(true);
              reset();
            }}
          >
            {retrying ? <span className="spinner" aria-hidden="true" /> : null}
            {retrying ? "Retrying…" : "Try again"}
          </button>
          <Link className="btn" href="/">
            Atlas One home
          </Link>
          <Link className="btn" href="/dispatch">
            Dispatch
          </Link>
        </>
      }
    />
  );
}

import Link from "next/link";
import { ErrorFrame } from "@/components/error-frame";

export default function NotFound() {
  return (
    <ErrorFrame
      code="404"
      label="Page not found"
      title="That page is not here."
      text="The link may be old, or the page may have been removed. The four sections below hold everything Atlas publishes."
      note="Check the address, or follow a link from Dispatch."
      actions={
        <>
          <Link className="btn btn-primary" href="/">
            Atlas One home
          </Link>
          <Link className="btn" href="/dispatch">
            Read Dispatch
          </Link>
        </>
      }
    />
  );
}

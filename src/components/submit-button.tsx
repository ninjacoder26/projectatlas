"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  pendingLabel = "Saving…",
  className = "btn btn-primary",
  name,
  value,
  formAction,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
  name?: string;
  value?: string;
  /** Points this button at a different server action within the same form. */
  formAction?: (formData: FormData) => Promise<void>;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      className={className}
      type="submit"
      disabled={pending}
      name={name}
      value={value}
      formAction={formAction}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}

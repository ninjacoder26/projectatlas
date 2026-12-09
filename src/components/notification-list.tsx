"use client";

import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { readAllNotifications, readNotification } from "@/lib/actions/account";

export type NotificationItem = {
  id: string;
  title: string;
  body: string | null;
  href: string | null;
  read: boolean;
  kindLabel: string;
  dateLabel: string;
};

/**
 * Notifications mark themselves read the moment they are clicked. The server
 * action then confirms it; if it fails, the optimistic state is dropped and
 * the unread marker returns.
 */
export function NotificationSection({ items }: { items: NotificationItem[] }) {
  const [notifications, markRead] = useOptimistic(
    items,
    (state: NotificationItem[], ids: string[] | "all") =>
      state.map((item) =>
        ids === "all" || ids.includes(item.id) ? { ...item, read: true } : item,
      ),
  );
  const [pending, startTransition] = useTransition();
  const unread = notifications.some((item) => !item.read);

  function markOne(id: string) {
    startTransition(async () => {
      markRead([id]);
      const data = new FormData();
      data.set("id", id);
      await readNotification(data);
    });
  }

  function markAll() {
    startTransition(async () => {
      markRead("all");
      await readAllNotifications();
    });
  }

  return (
    <section aria-busy={pending || undefined}>
      <div className="section-head">
        <h2>Notifications</h2>
        {unread ? (
          <button
            type="button"
            className="btn btn-sm btn-quiet"
            onClick={markAll}
            disabled={pending}
            aria-busy={pending || undefined}
          >
            {pending ? <span className="spinner" aria-hidden="true" /> : null}
            Mark all read
          </button>
        ) : null}
      </div>
      {notifications.length === 0 ? (
        <p className="hint">
          Nothing yet. Registrations, results and announcements appear here.
        </p>
      ) : (
        <div className="rows" style={{ borderTop: 0 }}>
          {notifications.map((notification) => (
            <div
              className="row-plain"
              key={notification.id}
              style={{ alignItems: "flex-start", padding: "12px 0" }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ color: notification.read ? "var(--text-muted)" : "var(--text)" }}>
                  {notification.href ? (
                    <Link href={notification.href}>{notification.title}</Link>
                  ) : (
                    notification.title
                  )}
                </div>
                {notification.body ? (
                  <div className="row-sub" style={{ marginTop: 2 }}>
                    {notification.body}
                  </div>
                ) : null}
                <div className="hint" style={{ marginTop: 4 }}>
                  {notification.kindLabel} · {notification.dateLabel}
                </div>
              </div>
              {!notification.read ? (
                <button
                  type="button"
                  className="row-action"
                  onClick={() => markOne(notification.id)}
                  disabled={pending}
                  aria-label={`Mark ${notification.title} as read`}
                >
                  Mark read
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

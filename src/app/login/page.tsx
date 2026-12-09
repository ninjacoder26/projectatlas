import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getViewer } from "@/lib/auth/viewer";
import { getEnv } from "@/lib/env";
import { Icon } from "@/components/icons";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  "discord-not-configured":
    "Discord sign-in is not configured on this deployment. Set DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET and SESSION_SECRET.",
  "access-denied": "The Discord authorization was cancelled.",
  "missing-code": "Discord did not return an authorization code. Try again.",
  "expired-state": "That sign-in attempt expired. Start again.",
  "state-mismatch": "That sign-in attempt could not be verified. Start again.",
  "token-exchange": "Discord rejected the sign-in. Check the application configuration.",
  profile: "Your Discord profile could not be read. Try again in a moment.",
  "dev-auth-disabled": "Local sign-in is disabled on this deployment.",
};

const POINTS: Array<{ title: string; text: string }> = [
  {
    title: "Events",
    text: "Register, join a waitlist and check in.",
  },
  {
    title: "Competitions",
    text: "Enter solo or with a team, then follow the bracket.",
  },
  {
    title: "Workshop",
    text: "Publish what you are building.",
  },
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const viewer = await getViewer();
  const next = params.next && params.next.startsWith("/") ? params.next : "/";
  if (viewer) redirect(next);
  const env = getEnv();
  const configured = Boolean(env.discordClientId && env.discordClientSecret);
  const error = params.error ? ERRORS[params.error] ?? "Sign-in failed. Try again." : null;

  return (
    <div className="auth">
      <div className="auth-brand">
        <Link href="/" className="brand" aria-label="Atlas One home">
          <span className="brand-mark">
            <Icon name="logo" size={17} />
          </span>
          Atlas <span>One</span>
        </Link>

        <div>
          <h1 className="auth-title">
            One account for <em>all of Atlas</em>.
          </h1>
          <p className="auth-lede">
            Events, tournaments, hackathons and the workshop use the same Discord identity. No
            extra password.
          </p>
          <div className="auth-list" style={{ marginTop: 28 }}>
            {POINTS.map((point) => (
              <div className="auth-item" key={point.title}>
                <Icon name="check" size={15} />
                <span>
                  <strong>{point.title}</strong>
                  {point.text}
                </span>
              </div>
            ))}
          </div>
        </div>

        <p className="auth-field-note">Project Atlas · community platform</p>
      </div>

      <div className="auth-panel">
        <div className="auth-card">
          <div className="eyebrow">Sign in</div>
          <h1 style={{ marginTop: 10 }}>Continue with Discord.</h1>
          <p className="hint">
            Your Discord confirms who you are. Atlas membership is checked separately, and admin
            access is handed out by the team.
          </p>

          {error ? (
            <div className="notice notice-error" style={{ marginTop: 22 }} role="alert">
              {error}
            </div>
          ) : null}

          <div className="stack stack-md" style={{ marginTop: 24 }}>
            {configured ? (
              <a
                className="btn btn-primary btn-block"
                href={`/auth/login?next=${encodeURIComponent(next)}`}
              >
                Continue with Discord
                <Icon name="arrow-right" size={15} />
              </a>
            ) : (
              <p className="hint">
                Discord sign-in is not configured. Set the Discord environment variables
                described in the README, then reload.
              </p>
            )}
            <Link className="btn btn-block" href="/">
              Back to Atlas One
            </Link>
          </div>

          <p className="auth-foot">
            We request only your Discord identity. Guild membership is checked with the server
            bot, and no messages are read.
          </p>

          {env.devAuth ? (
            <div className="panel" style={{ marginTop: 24 }}>
              <div className="panel-head">
                <h3>Local development</h3>
                <span className="tag">Dev only</span>
              </div>
              <p className="hint" style={{ margin: 0, marginBottom: 12 }}>
                ATLASHUB_DEV_AUTH is enabled. These accounts exist only on this machine.
              </p>
              <div className="chips">
                {["owner", "admin", "event_manager", "member", "guest"].map((role) => (
                  <a
                    className="chip"
                    key={role}
                    href={`/auth/dev?as=${role}&next=${encodeURIComponent(next)}`}
                  >
                    {role}
                  </a>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

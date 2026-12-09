import { Skeleton } from "@/components/skeleton";

export default function AdminLoading() {
  return (
    <div role="status" aria-live="polite" aria-label="Loading administration">
      <div className="sk-page-head">
        <Skeleton width={78} height={9} />
        <Skeleton width={220} height={22} />
      </div>
      <div className="summary-grid">
        {Array.from({ length: 4 }).map((_, index) => (
          <div className="summary-cell" key={index}>
            <Skeleton width={64} height={24} />
            <div style={{ marginTop: 10 }}>
              <Skeleton width={92} height={9} />
            </div>
          </div>
        ))}
      </div>
      <div className="admin-grid">
        {Array.from({ length: 2 }).map((_, index) => (
          <section key={index}>
            <div className="section-head">
              <Skeleton width={140} height={13} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {Array.from({ length: 4 }).map((__, row) => (
                <Skeleton key={row} height={11} width={`${88 - row * 12}%`} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

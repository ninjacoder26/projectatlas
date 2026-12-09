/** Placeholder blocks that match the shape of the content they replace. */

export function Skeleton({
  width,
  height,
  className = "",
}: {
  width?: number | string;
  height?: number | string;
  className?: string;
}) {
  return (
    <span
      className={`sk ${className}`.trim()}
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}

export function RowSkeleton({ width = "72%" }: { width?: string }) {
  return (
    <div className="sk-row">
      <Skeleton width={86} height={10} />
      <span style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <Skeleton width={width} height={13} />
        <Skeleton width="46%" height={9} />
      </span>
      <Skeleton width={62} height={9} />
    </div>
  );
}

export function PageSkeleton({
  rows = 4,
  label,
}: {
  rows?: number;
  label: string;
}) {
  return (
    <div className="shell page" role="status" aria-live="polite" aria-label={label}>
      <div className="sk-page-head">
        <Skeleton width={92} height={9} />
        <Skeleton width={280} height={26} />
        <Skeleton width="48%" height={11} />
      </div>
      <div className="sk-rows">
        {Array.from({ length: rows }).map((_, index) => (
          <RowSkeleton key={index} width={index % 2 === 0 ? "72%" : "58%"} />
        ))}
      </div>
      <span className="visually-hidden">{label}</span>
    </div>
  );
}

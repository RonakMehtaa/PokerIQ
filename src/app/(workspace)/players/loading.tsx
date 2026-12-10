export default function LoadingStudy() {
  return (
    <div
      role="status"
      aria-label="Loading study report"
      className="grid animate-pulse gap-3"
    >
      <div className="h-9 w-48 rounded bg-muted" />
      <div className="h-16 rounded bg-muted" />
      <div className="h-52 rounded bg-muted" />
    </div>
  );
}

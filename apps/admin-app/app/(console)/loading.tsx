export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="animate-pulse">
      <div className="mb-6 h-8 w-56 rounded-control bg-line" />
      <div className="mb-4 h-24 rounded-card bg-line" />
      <div className="h-72 rounded-card bg-line" />
    </div>
  );
}

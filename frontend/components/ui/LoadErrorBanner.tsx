// Friendly server-rendered feedback for pages whose data could not be loaded.
export default function LoadErrorBanner({ resource }: { resource: string }) {
  return (
    <div role="alert" className="rounded-xl border border-danger/30 bg-danger-subtle p-4 text-sm text-danger">
      <p className="font-semibold">Unable to load {resource}</p>
      <p className="mt-1">Please check your connection and refresh the page to try again.</p>
    </div>
  );
}

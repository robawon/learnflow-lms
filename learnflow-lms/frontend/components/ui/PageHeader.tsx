// Page header matching the clean bento dashboard style with title, subtitle, and right-aligned pill actions.
export default function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-serif text-2xl sm:text-[32px] leading-tight font-bold tracking-tight text-main">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-sm text-muted max-w-2xl">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{action}</div>}
    </div>
  );
}

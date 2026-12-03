export default function RootLoading() {
  return (
    <div className="mx-auto max-w-7xl animate-pulse space-y-5">
      <div className="h-36 rounded-2xl border border-zinc-200/80 bg-white/80 dark:border-white/[0.07] dark:bg-white/[0.03]" />
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <div className="h-64 rounded-2xl border border-zinc-200/80 bg-white/80 dark:border-white/[0.07] dark:bg-white/[0.03]" />
          <div className="h-44 rounded-2xl border border-zinc-200/80 bg-white/80 dark:border-white/[0.07] dark:bg-white/[0.03]" />
        </div>
        <div className="space-y-4 lg:col-span-4">
          <div className="h-56 rounded-2xl border border-zinc-200/80 bg-white/80 dark:border-white/[0.07] dark:bg-white/[0.03]" />
          <div className="h-48 rounded-2xl border border-zinc-200/80 bg-white/80 dark:border-white/[0.07] dark:bg-white/[0.03]" />
        </div>
      </div>
    </div>
  );
}

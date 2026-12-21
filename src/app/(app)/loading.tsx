// src/app/(app)/loading.tsx - kerangka tampil seketika saat halaman tujuan belum siap,
// supaya klik navigasi langsung terasa merespons (bukan halaman lama yang diam membeku).
export default function AppLoading() {
  return (
    <div className="flex animate-pulse flex-col gap-5" role="status" aria-label="Loading">
      <div className="flex flex-col gap-2">
        <div className="h-9 w-48 rounded-xl bg-border/70" />
        <div className="h-4 w-72 max-w-full rounded-lg bg-border/50" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="h-32 rounded-2xl border border-border bg-surface" />
        <div className="h-32 rounded-2xl border border-border bg-surface" />
        <div className="h-32 rounded-2xl border border-border bg-surface" />
        <div className="h-32 rounded-2xl border border-border bg-surface" />
      </div>
    </div>
  );
}

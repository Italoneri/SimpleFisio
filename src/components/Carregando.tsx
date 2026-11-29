export function Carregando() {
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="text-xl font-bold">
        Carregando…
      </p>
      <div className="flex flex-col gap-4" aria-busy="true">
        <div className="h-14 animate-pulse rounded-xl bg-borda motion-reduce:animate-none" />
        <div className="h-14 animate-pulse rounded-xl bg-borda motion-reduce:animate-none" />
        <div className="h-14 animate-pulse rounded-xl bg-borda motion-reduce:animate-none" />
      </div>
    </div>
  );
}

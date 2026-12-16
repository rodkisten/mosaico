const areas = [
  {
    label: "Listas",
    detail: "Organize suas timelines",
    accent: "text-violet-300",
  },
  { label: "Perfis", detail: "Encontre pessoas", accent: "text-cyan-300" },
  { label: "Coleções", detail: "Guarde referências", accent: "text-rose-300" },
  {
    label: "Recentes",
    detail: "Retome suas atividades",
    accent: "text-green-300",
  },
];

export function Overview() {
  return (
    <div data-rsc="overview" className="space-y-4">
      <section className="space-y-3 rounded-[2rem] border border-white/10 bg-gradient-to-br from-zinc-800 to-zinc-950 p-6">
        <p className="text-xs font-medium uppercase tracking-widest text-violet-300">
          Seu espaço digital
        </p>
        <h2 className="text-3xl font-semibold tracking-tight">
          Many pieces. One place.
        </h2>
        <p className="max-w-md text-sm text-zinc-400">
          X e Instagram, organizados em um único lugar.
        </p>
      </section>
      <div className="grid grid-cols-2 gap-3">
        {areas.map(({ label, detail, accent }) => (
          <section
            key={label}
            className="space-y-2 rounded-3xl border border-white/10 bg-zinc-900 p-4"
          >
            <h3 className={`font-medium ${accent}`}>{label}</h3>
            <p className="text-xs text-zinc-400">{detail}</p>
            <p className="text-xs text-zinc-500">Aguardando sincronização</p>
          </section>
        ))}
      </div>
    </div>
  );
}

export function Logo() {
  return (
    <span className="grid size-8 grid-cols-3 gap-0.5" aria-hidden="true">
      {[
        "bg-violet-300",
        "bg-indigo-400",
        "bg-blue-400",
        "bg-pink-300",
        "bg-zinc-100",
        "bg-cyan-300",
        "bg-rose-300",
        "bg-orange-300",
        "bg-green-300",
      ].map((color) => (
        <span key={color} className={`rounded-[35%] ${color}`} />
      ))}
    </span>
  );
}

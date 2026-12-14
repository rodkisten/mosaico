import { rankHistory } from './search-history';
import type { SearchState } from './search-repository';
export function SearchLibrary({
  state,
  onQuery,
  onPreset,
  onRemove,
  onFavorite,
}: {
  state: SearchState;
  onQuery: (query: string) => void;
  onPreset: (fields: Record<string, string>) => void;
  onRemove: (query: string) => void;
  onFavorite: (query: string) => void;
}) {
  return (
    <div className="x3:grid x3:gap-3">
      <strong>Favoritos</strong>
      {state.favorites.map((q) => (
        <div key={q} className="x3:flex x3:gap-2">
          <button className="x3:flex-1 x3:text-left" onClick={() => onQuery(q)}>
            {q}
          </button>
          <button aria-label="Remover favorito" onClick={() => onFavorite(q)}>
            ★
          </button>
        </div>
      ))}
      <strong>Presets</strong>
      {state.presets.map((p) => (
        <button key={p.id} className="native-action" onClick={() => onPreset(p.fields)}>
          {p.name}
        </button>
      ))}
      <strong>Histórico</strong>
      {rankHistory(state.history).map((e) => (
        <div key={e.query} className="x3:flex x3:gap-2">
          <button className="x3:flex-1 x3:text-left" onClick={() => onQuery(e.query)}>
            {e.query} <small>{e.uses} usos</small>
          </button>
          <button aria-label="Favoritar" onClick={() => onFavorite(e.query)}>
            {state.favorites.includes(e.query) ? '★' : '☆'}
          </button>
          <button aria-label="Excluir histórico" onClick={() => onRemove(e.query)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

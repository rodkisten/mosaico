import { useState } from 'react';
import { NativePortal, useNativeLocation } from './native-portal';
import { useQuery } from '@tanstack/react-query';
import { accountId, read, type List } from './list-cache';
import { listSelection, replaceList, tokens, tokenColor } from './search-tokens';


function SearchControls({ query, account }: { query: string; account: string }) {
  const [filter, setFilter] = useState('');
  const selection = listSelection(query);
  const { data = [] } = useQuery({
    queryKey: ['native-search-lists', account],
    queryFn: () => read<List[]>('lists', [], account),
    enabled: Boolean(account),
  });
  const lists = data.filter(l => l.ownership === 'owned' && /^\d+$/.test(l.id));
  const visible = lists.filter(l => l.id === selection.id || l.name.toLowerCase().includes(filter.toLowerCase()) || l.id.includes(filter));
  return <div style={{display:'grid',gap:8,padding:'8px 12px',fontSize:13}}>
    <div aria-label="Query destacada" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>
      {tokens(query).map((token,i) => <span key={i} style={{color:tokenColor(token)}}>{token}</span>)}
    </div>
    {selection.editable && <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
      <input aria-label="Filtrar listas" placeholder="Buscar lista…" value={filter} onChange={e=>setFilter(e.target.value)} style={{border:'1px solid #8886',borderRadius:999,padding:6,background:'transparent',color:'inherit',minWidth:0}} />
      <select aria-label="Lista da timeline" value={selection.id} onChange={e=>{
        const url = new URL(location.href);
        if (url.pathname !== '/search' || url.searchParams.get('q') !== query) return;
        url.searchParams.set('q',replaceList(query,e.target.value));
        location.assign(url.href);
      }} style={{border:'1px solid #8886',borderRadius:999,padding:6,background:'transparent',color:'inherit',maxWidth:'100%'}}>
        {!lists.some(l=>l.id===selection.id) && <option value={selection.id}>Lista #{selection.id}</option>}
        {visible.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
    </div>}
  </div>;
}

export function NativeSearch({ enabled }: { enabled: boolean }) {
  const url = useNativeLocation();
  const query = new URLSearchParams(url.split('?')[1] ?? '').get('q') ?? '';
  const account = accountId();
  return <NativePortal enabled={Boolean(enabled && url.split('?')[0] === '/search' && query && account)}
    selector='[data-testid="primaryColumn"] form:has([data-testid="SearchBox_Search_Input"])' name="native-search">
    <SearchControls key={account} query={query} account={account}/>
  </NativePortal>;
}

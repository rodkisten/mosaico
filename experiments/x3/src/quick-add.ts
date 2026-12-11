export function reconcileQuickAdd(enabled:boolean,open:(handle:string)=>void){
 if(!enabled){document.querySelectorAll('[data-x3-add]').forEach(e=>e.remove());return;}
 const reserved=/^(home|explore|search|i|messages|notifications|settings|lists|compose|login|signup|bookmarks|premium|communities|jobs)$/i;
 function mount(target:Element,handle:string){
 if(!/^[a-zA-Z0-9_]{1,15}$/.test(handle)||reserved.test(handle))return;
 const existing=target.querySelector<HTMLButtonElement>('[data-x3-add]');
 if(existing?.dataset.x3Add===handle)return;existing?.remove();
 const button=document.createElement('button');button.type='button';button.dataset.x3Add=handle;button.setAttribute('aria-label','Adicionar @'+handle+' a listas');button.title='Adicionar a listas';button.style.cssText='display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:999px;background:transparent;color:inherit;cursor:pointer;padding:8px';
 button.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6h12M4 12h9M4 18h9M19 10v8m-4-4h8"/></svg>';
 button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();open(handle);});target.append(button);
 }
 const profile=location.pathname.match(/^\/([a-zA-Z0-9_]{1,15})(?:\/(?:media|with_replies|highlights))?\/?$/)?.[1];
 const name=document.querySelector('[data-testid="UserName"]');if(profile&&name&&!name.closest('article'))mount(name,profile);
 for(const tweet of document.querySelectorAll('article[data-testid="tweet"]')){
 const author=tweet.querySelector('[data-testid="User-Name"]');const link=author?.querySelector<HTMLAnchorElement>('a[href]');const handle=link?.pathname.match(/^\/([a-zA-Z0-9_]{1,15})$/)?.[1];const group=tweet.querySelector('[role="group"]');if(handle&&group)mount(group,handle);
 }
}

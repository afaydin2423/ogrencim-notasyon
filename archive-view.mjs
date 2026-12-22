// Build a new DOM tree from inert parsed source; NEVER insert an original node or attribute.
// Allowed static text/table formatting only. No original URLs, CSS, images, events or scripts.
const allowed=new Set('h1 h2 h3 h4 h5 h6 p div section article blockquote ul ol li dl dt dd table caption thead tbody tfoot tr th td pre code strong b em i u s small span br hr'.split(' '));
const drop=new Set('head script style link meta base iframe frame object embed svg math template noscript form input button select option textarea audio video source track canvas img picture portal'.split(' '));
export function copySafeReportNodes(sourceRoot,target,doc=document){
 let count=0;
 const walk=(node,parent,depth)=>{
  if(++count>10000||depth>60)throw Error('archive_complexity');
  if(node.nodeType===3){parent.append(doc.createTextNode(node.nodeValue||''));return}
  if(node.nodeType!==1)return;
  const tag=String(node.localName||'').toLowerCase();
  if(drop.has(tag)||node.namespaceURI!=='http://www.w3.org/1999/xhtml')return;
  const next=allowed.has(tag)?doc.createElement(tag):parent;
  if(next!==parent)parent.append(next);
  for(const child of node.childNodes)walk(child,next,depth+1);
 };
 for(const child of sourceRoot.childNodes)walk(child,target,0);
 return count;
}
export function renderArchiveReport(source,target,doc=document){
 target.replaceChildren();
 if(typeof source!=='string'||new TextEncoder().encode(source).length>220000)throw Error('invalid_archive_source');
 // A template's detached contents are inert; only freshly created allowlisted nodes are used.
 // A strict text-only fallback is used when parsing/sanitizing fails.
 const t=doc.createElement('template');
 const fragment=doc.createDocumentFragment();
 try{
  t.innerHTML=source;
  copySafeReportNodes(t.content,fragment,doc);
  target.append(fragment);
  if(!target.textContent.trim())target.textContent='Bu raporun güvenli metin önizlemesi boş. Özgün metin kaynağını açabilirsiniz.';
 }catch{
  target.replaceChildren(doc.createTextNode('Bu rapor güvenli biçimde düzenlenemedi. Özgün metin kaynağını açabilirsiniz.'));
 }finally{t.content.replaceChildren()}
}

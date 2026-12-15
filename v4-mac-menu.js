/* V4_LOGIN_LOCK_1 */
(()=>{
 const menu = document.getElementById('studentHistoryButton');
 if (!menu) return;
 const button = document.createElement('button');
 button.type='button';
 button.textContent='Bilgisayara Karşı Oyna';
 button.setAttribute('aria-haspopup','dialog');
 button.setAttribute('aria-controls','v4ComputerMatch');
 menu.after(button);

 const dialog=document.createElement('dialog');
 dialog.id='v4ComputerMatch';
 dialog.setAttribute('aria-label',button.textContent);
 dialog.style.cssText='width:min(1120px,98vw);height:min(92dvh,900px);max-width:98vw;max-height:96dvh;padding:12px;border:1px solid #b9d3c5;border-radius:14px;';
 const close=document.createElement('button');
 close.type='button';
 close.textContent='Notasyona Dön';
 close.onclick=()=>dialog.close();
 let frame=document.createElement('iframe');
 frame.allow='autoplay';frame.title='Bilgisayara Karşı Oyna';
 frame.style.cssText='display:block;width:100%;height:calc(100% - 42px);border:0;';
 const sheet=document.createElement('style');
 sheet.textContent=`
 html:has(#v4ComputerMatch[open]),body:has(#v4ComputerMatch[open]){overflow:hidden}
 #v4ComputerMatch[open]{display:flex;flex-direction:column;box-sizing:border-box;overflow:hidden;gap:4px;height:94vh;height:94dvh}
 #v4ComputerMatch>button{align-self:flex-start;flex:none;width:auto;margin:0;min-height:40px;padding:6px 14px;touch-action:manipulation}
 #v4ComputerMatch>iframe{box-sizing:border-box!important;min-width:0!important;max-width:100%!important;flex:1 1 0%;min-height:0;width:100%;height:0!important}
 @media(max-width:1180px),(pointer:coarse){
 #v4ComputerMatch[open]{position:fixed!important;inset:0 auto auto 0!important;min-width:0!important;min-height:0!important;width:var(--match-w,100vw)!important;height:var(--match-h,100vh)!important;max-height:100dvh!important;max-width:100vw!important;margin:0;border:0!important;border-radius:0!important;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)!important}
 #v4ComputerMatch>button{min-height:44px}
 }`;
 document.head.append(sheet);
 const ios=/iPhone|iPod|iPad/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 let compact=false;
 if(ios){
  try{compact=localStorage.getItem('v4-fit-ios')==='1'}catch{}
  sheet.textContent+=`
   #v4ComputerMatch[open]{left:var(--match-x,0px)!important;top:var(--match-y,0px)!important;max-width:var(--match-w,100vw)!important;min-width:0!important;box-sizing:border-box!important}
   #v4ComputerMatch>iframe{width:1px!important;min-width:100%!important;max-width:100%!important;align-self:center}
   #v4ComputerMatch>.matchTop{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px;flex:none;padding:2px 4px;box-sizing:border-box;width:100%}
   #v4ComputerMatch>.matchTop button{min-width:0;width:auto;min-height:40px;padding:5px 8px;margin:0;font:600 13px system-ui;white-space:normal;touch-action:manipulation}
   input[autocomplete="username"],input[type="password"]{font-size:16px!important}
  `;
  const row=document.createElement('div'),fit=document.createElement('button');
  row.className='matchTop';fit.type='button';
  const label=()=>{fit.textContent=compact?'Normal boyut':'Ekrana sığdır';fit.setAttribute('aria-pressed',String(compact))};
  label();
  fit.onclick=()=>{
   compact=!compact;label();
   try{localStorage.setItem('v4-fit-ios',compact?'1':'0')}catch{}
   fitMatch();
  };
  row.append(close,fit);dialog.append(row,frame);
 }else dialog.append(close,frame);
 document.body.append(dialog);
 const account=()=>window.int26isLoggedIn?.()?window.v4GuestKey?.()?'guest:'+window.v4GuestKey():document.getElementById('int26user')?.value.trim()||'':'';
 function fitMatch(){
  if(!dialog.open)return;
  const v=window.visualViewport;
  if(!ios&&v&&v.scale>1.02)return;
  const w=Math.floor(Math.min(window.innerWidth,document.documentElement.clientWidth||window.innerWidth,v?.width||Infinity));
  const h=Math.floor(Math.min(window.innerHeight,v?.height||Infinity));
  if(w&&h){
   if(ios){
    dialog.style.setProperty('--match-x',Math.max(0,Math.floor(v?.offsetLeft||0))+'px');
    dialog.style.setProperty('--match-y',Math.max(0,Math.floor(v?.offsetTop||0))+'px');
   }
   dialog.style.setProperty('--match-w',w+'px');
   dialog.style.setProperty('--match-h',h+'px');
   if(ios){
    const css=getComputedStyle(dialog);
    const available=Math.floor(w-(parseFloat(css.paddingLeft)||0)-(parseFloat(css.paddingRight)||0));
    const width=Math.max(1,Math.min(available,frame.clientWidth||available));
    const doc=frame.contentDocument;
    if(!doc?.body||!doc.getElementById('board'))return;
    let rule=doc.getElementById('v4-ios-fit');
    if(!rule){rule=doc.createElement('style');rule.id='v4-ios-fit';doc.head.append(rule)}
    const inset=compact?Math.min(0.11*width,Math.max(0,(width-260)/2)):0;
    const limit=Math.floor(width-2*inset);
    const style=`
     html,body{margin:0!important;padding:0!important;min-width:0!important;width:${width}px!important;max-width:100%!important;-webkit-text-size-adjust:100%}
     header,#matchView{box-sizing:border-box!important;width:${limit}px!important;max-width:100%!important;margin-inline:auto!important;min-width:0!important}
     header{flex-wrap:wrap;height:auto;min-height:36px;justify-content:space-between}
     .top-menu span{white-space:normal}
     ${limit<=600?`
     #matchView{padding:4px!important}
     .layout{display:flex!important;flex-direction:column;gap:6px;width:100%!important;min-width:0}
     .layout>.panel{min-width:0!important;width:100%!important;max-width:100%!important;box-sizing:border-box!important}
     .layout section{padding:4px!important}
     .layout form{overflow:visible;max-height:none;display:block}
     .bar{flex-wrap:wrap;gap:4px}
     .board{--edge:14px;width:calc(100% - 28px)!important;height:auto!important;aspect-ratio:1/1;margin-inline:auto!important}
     .tools button{font-size:12px;min-width:0;overflow-wrap:anywhere}
     .colors label{min-width:0;overflow-wrap:anywhere}
     `:`.layout{--size:min(var(--view) - var(--space),${limit}px - var(--side) - 50px)}`}
    `;
    if(rule.textContent!==style)rule.textContent=style;
   }
  }
 }
 window.addEventListener('resize',fitMatch);
 window.visualViewport?.addEventListener('resize',fitMatch);
 if(ios){
  window.visualViewport?.addEventListener('scroll',fitMatch);
  frame.addEventListener('load',fitMatch);
  window.addEventListener('pageshow',fitMatch);
  if(window.ResizeObserver)new ResizeObserver(fitMatch).observe(dialog);
 }
 let lastAccount;
 window.addEventListener('v4-reopen-match',()=>{if(!account())return;frame.addEventListener('load',()=>{if(account()===lastAccount&&dialog.open)frame.contentWindow.resumeSavedMatch?.()},{once:true});button.click()});
 button.onclick=()=>{if(!window.v4GateOpen?.()||!account())return;
  const current=account();
  if(lastAccount!==current&&frame.hasAttribute('src')){
   const clean=frame.cloneNode(false);
   clean.removeAttribute('src');frame.replaceWith(clean);frame=clean;
  }
  lastAccount=current;
  if(!frame.hasAttribute('src'))frame.src='./bilgisayara-karsi/?v=20';
  if(!dialog.open)dialog.showModal();
  fitMatch();requestAnimationFrame(fitMatch);
 };
 dialog.addEventListener('close',()=>button.focus());

 let sending=false;
 window.addEventListener('message',async event=>{
  if(event.origin!==location.origin||event.source!==frame.contentWindow||
     event.data?.type!=='v4-computer-game-send'||sending)return;
  const recipient=event.source;
  const reply=(ok,message)=>recipient===frame.contentWindow&&recipient.postMessage({type:'v4-computer-game-result',ok,message},location.origin);
  if(!window.int26isLoggedIn?.()||account()!==lastAccount){
   reply(false,'Göndermeden önce öğrenci hesabını kontrol et. Misafir maçını PGN olarak indir.');
   return;
  }
  const pgn=event.data.pgn;
  if(typeof pgn!=='string'||!/^\[Event "Bilgisayara karşı · Seviye [1-6] · \d+\+\d+"\]/u.test(pgn)){
   reply(false,'Maç bilgileri doğrulanamadı.');
   return;
  }
  const tc=pgn.match(/^\[TimeControl "(\d+)\+\d+"\]$/m);
  if(!tc||Number(tc[1])<600){reply(false,'Başlangıç süresi en az 10 dakika olmalı.');return}
  sending=true;
  try{
   const ok=await window.int26send({computerPgn:pgn});
   const message=document.getElementById('int26status')?.textContent;
   reply(ok===true,ok===true?'Maç antrenörüne gönderildi.':ok===false?'Gönderim iptal edildi.':message||'Gönderim tamamlanamadı.');
  }catch{
   reply(false,'Gönderim tamamlanamadı.');
  }finally{sending=false;}
 });
})();

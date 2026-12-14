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
 const frame=document.createElement('iframe');
 frame.title='Bilgisayara Karşı Oyna';
 frame.style.cssText='display:block;width:100%;height:calc(100% - 42px);border:0;';
 dialog.append(close,frame);
 document.body.append(dialog);
 button.onclick=()=>{
  if(!frame.hasAttribute('src'))frame.src='./bilgisayara-karsi/';
  if(!dialog.open)dialog.showModal();
 };
 dialog.addEventListener('close',()=>button.focus());

 let sending=false;
 window.addEventListener('message',async event=>{
  if(event.origin!==location.origin||event.source!==frame.contentWindow||
     event.data?.type!=='v4-computer-game-send'||sending)return;
  const reply=(ok,message)=>frame.contentWindow.postMessage({type:'v4-computer-game-result',ok,message},location.origin);
  if(!window.int26isLoggedIn?.()){
   reply(false,'Göndermek için Notasyona Dön düğmesiyle öğrenci hesabına giriş yap.');
   return;
  }
  const pgn=event.data.pgn;
  if(typeof pgn!=='string'||!/^\[Event "Bilgisayara karşı · Seviye [1-5] · \d+\+\d+"\]/u.test(pgn)){
   reply(false,'Maç bilgileri doğrulanamadı.');
   return;
  }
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

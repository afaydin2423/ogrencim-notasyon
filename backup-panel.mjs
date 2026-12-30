import {makeBackupClient} from './backup-client.mjs';
import {reconcileBatch} from './recovery-client.mjs';
import {renderArchiveReport} from './archive-view.mjs';
// To be enabled only in the single approved production package.
const ENABLED=true;
const root=document.getElementById('afaydinBackupPanel');
const role=root?.dataset.role;
if(ENABLED&&root&&['student','teacher'].includes(role))mount();
function mount(){
 const c=makeBackupClient(role,{enabled:true});
 const readOnly=!c.businessWriteEnabled();
 root.dataset.backupEnabled='1';
 // Original V4 login lock still freezes everything outside this specific panel.
 root.inert=false;delete root.dataset.v4Frozen;
 const add=(tag,text='',parent=root)=>{
  const n=document.createElement(tag);if(text)n.textContent=text;parent.append(n);return n;
 };
 const title=add('h3',role==='student'?'Yedek bağlantı – Öğrenci':'Yedek bağlantı – Öğretmen');
 const msg=add('p','Ana sunucu kontrol ediliyor…');msg.setAttribute('role','status');
 const loginBox=add('div'),ops=add('div');ops.hidden=true;
 const user=add('input','',loginBox);user.placeholder='Mevcut kullanıcı adı';user.autocomplete='username';user.setAttribute('aria-label','Yedek kullanıcı adı');
 const pass=add('input','',loginBox);pass.type='password';pass.autocomplete='current-password';pass.placeholder='Mevcut şifre';pass.setAttribute('aria-label','Yedek şifre');
 const login=add('button','Yedek sisteme giriş',loginBox);login.type='button';
 const refresh=add('button','Yenile',ops);refresh.type='button';
 const exit=add('button','Yedek oturumu kapat',ops);exit.type='button';
 const sync=add('button','Ana sunucuya aktar',ops);sync.type='button';sync.hidden=true;
 const data=add('div','',ops);
 const privateInputs=[];
 let selection=null,busy=false,loggingOut=false,uiRevision=0,logoutConfirmed=true,availability='unknown',sessionWasActive=false,closed=false,checking=false,nextRecovery=0,lastBridge=null;
 function show(text){msg.textContent=text}
 function reset(){clearArchive();data.replaceChildren();for(const el of privateInputs)el.value='';selection=null;ops.hidden=true;loginBox.hidden=false}
 function updateBusy(){
  root.setAttribute('aria-busy',String(busy||loggingOut));
  login.disabled=busy||loggingOut||availability!=='backup_available';
 }
 function closedMessage(){return logoutConfirmed?'Yedek oturum kapatıldı.':'Yedek oturum yerelde kapatıldı; sunucu çıkışı doğrulanamadı.'}
 async function closeSession(){
  if(closed||loggingOut)return;
  loggingOut=true;uiRevision++;updateBusy();
  // c.logout clears the local session before awaiting network revocation.
  const revocation=c.logout();
  sessionWasActive=false;reset();pass.value='';user.value='';
  show('Yedek oturum kapatılıyor…');
  try{logoutConfirmed=await revocation===true}catch{logoutConfirmed=false}
  finally{
   loggingOut=false;reset();show(closedMessage());updateBusy();
  }
 }
 async function run(fn){
  if(busy||loggingOut||closed)return;busy=true;const rev=uiRevision;updateBusy();
  show('Yedek işlem sürüyor…');
  try{await fn()}catch(e){
   if(rev!==uiRevision||closed)return;
   const expired=!c.active();
   if(expired){reset();sessionWasActive=false;}
   const messages={shared_write_unavailable:'Yedek merkez salt okunur. Yeni kayıt veya aktarım yapılmadı.',invalid_credentials:'Kullanıcı adı veya şifre doğrulanamadı.',outage_not_confirmed:'Kesinti doğrulanamadı. Ana sunucuyu kullanın.',session_expired:'Yedek oturumu sona erdi. Yeniden giriş yapın.',session_denied:'Oturum veya yetki doğrulanamadı.',record_conflict:'Kayıt çakışması var. Önceki kayıt korundu.',primary_recovery_or_backup_closed:'Ana sunucu dönmüş olabilir veya yedek kullanılamıyor. Gönderim durduruldu.'};
   show(messages[e.message]||'Yedek işlem doğrulanamadı. Kayıt gönderildi kabul edilmedi.');
  }finally{
   if(rev!==uiRevision||closed){reset();if(!closed&&!loggingOut)show(closedMessage())}
   busy=false;updateBusy()
  }
 }
 async function check(){
  if(closed||busy||loggingOut||checking)return;
  checking=true;const rev=uiRevision;
  try{
   const state=await c.check();if(closed||busy||loggingOut||rev!==uiRevision)return;availability=state;
   if(sessionWasActive&&!c.active()){reset();sessionWasActive=false;pass.value='';show('Yedek oturumu sona erdi.')}
   loginBox.hidden=state!=='backup_available'||c.active();
   root.hidden=state!=='backup_available'&&!c.active();
   updateBusy();
   sync.hidden=readOnly||state!=='primary_healthy';
   if(state==='backup_available'){
    nextRecovery=0;
    if(!c.active())show('Ana sunucu kesintisi doğrulandı. Yedek sisteme mevcut hesabınızla giriş yapabilirsiniz.');
    else show(readOnly?'Yedek oturum açık. Kayıtlar okunabilir; yeni gönderim ve aktarım kapalı.':'Yedek oturum açık. İşlemler ana sunucuya aktarılmayı bekler.');
   }else if(state==='primary_healthy'){
    if(readOnly){if(c.active())show('Ana sunucu geri geldi. Normal hesabınızı kullanın. Yedek kayıt aktarımı kapalı.');return;}
    const bridge=window.afaydinPrimarySyncBridge?.();
    if(!bridge){lastBridge=null;nextRecovery=0;}
    else if(!lastBridge||!lastBridge.stillSamePrimarySession()){lastBridge=bridge;nextRecovery=0;}
    if(bridge&&Date.now()>=nextRecovery){
     // Reopened/normal accounts poll sparingly. Existing outage session is checked sooner.
     nextRecovery=Date.now()+(c.active()?120000:900000);
     const s=await c.check({recovery:true});
     if(!closed&&!loggingOut&&rev===uiRevision&&s==='primary_healthy'&&c.recoveryReady())await run(async()=>{
      const n=await recover(bridge);
      if(n>0)nextRecovery=Date.now()+60000;
     });
    }else if(c.active()&&!bridge)show('Ana sunucu geri geldi. Aynı hesapla normal giriş yapın; yedek kuyruğu doğrulanarak aktarılacak.');
   }else if(c.active())show('Bağlantı doğrulanamadı. Yeni gönderim ve aktarım bekletiliyor.');
  }finally{checking=false}
 }
 async function recover(bridge){
  if(readOnly)throw Error('shared_write_unavailable');
  if(!bridge)throw Error('primary_login_required');
  const start=uiRevision;
  const current=()=>!closed&&!loggingOut&&start===uiRevision&&bridge.stillSamePrimarySession();
  const ready=async()=>current()&&await c.check({recovery:true})==='primary_healthy'&&c.recoveryReady()&&current()?'primary_healthy':'unknown';
  const count=await reconcileBatch(role,{...bridge,stillSamePrimarySession:current,check:ready,backupPlan:c.syncPlan,acknowledge:c.acknowledge});
  if(closed)return count;
  if(count>0||c.active()){
   root.hidden=false;
   show(count+' kayıt ana sunucuda doğrulandı. Kalan kayıtlar bir sonraki kontrolde tekrar denenecek.');
  }
  return count;
 }
 sync.addEventListener('click',()=>run(()=>recover(window.afaydinPrimarySyncBridge?.())));
 login.addEventListener('click',()=>run(async()=>{
  if(c.active())return;
  try{
   const a=await c.login(user.value.trim(),pass.value,true);
   pass.value='';user.value='';loginBox.hidden=true;ops.hidden=false;sessionWasActive=true;
   show(readOnly?'Yedek oturum salt okunur açıldı. Yeni gönderim ve aktarım kapalı.':(a.full_name?'Yedek öğrenci oturumu açıldı: '+a.full_name:'Yedek oturum açıldı.'));
   await list();
  }finally{pass.value=''}
 }));
 exit.addEventListener('click',()=>{void closeSession()});
 refresh.addEventListener('click',()=>run(list));
 function listMessage(parent,value){const p=add('p',value,parent);p.style.whiteSpace='pre-wrap';p.style.overflowWrap='anywhere';}
 // Historical snapshot and new queued records deliberately remain separate.
 // Never insert the original report HTML into the DOM or load any of its URLs.
 const archive=add('section','',ops);archive.setAttribute('aria-label','Geçmiş arşiv');
 add('h4','Geçmiş oyunlar ve raporlar (salt okunur)',archive);
 const archiveHint=add('p','Son onaylı yedekten okunur. Yeni kesinti kayıtları yukarıdaki kuyrukta görünür.',archive);
 const archiveButtons=add('div','',archive);
 const oldGames=add('button','Geçmiş oyunlar',archiveButtons);oldGames.type='button';
 const oldReports=add('button','Geçmiş raporlar',archiveButtons);oldReports.type='button';
 const previous=add('button','Önceki sayfa',archiveButtons);previous.type='button';previous.disabled=true;
 const next=add('button','Sonraki sayfa',archiveButtons);next.type='button';next.disabled=true;
 const archiveRows=add('div','',archive);
 const archiveSafe=add('div','',archive);archiveSafe.hidden=true;
 archiveSafe.setAttribute('aria-label','Güvenli rapor görünümü');
 archiveSafe.style.overflowWrap='anywhere';archiveSafe.style.overflowX='auto';archiveSafe.style.background='#fff';archiveSafe.style.color='#162e26';archiveSafe.style.padding='12px';archiveSafe.style.border='1px solid #aebdb7';archiveSafe.style.borderRadius='6px';
 const sourceToggle=add('button','Özgün metin kaynağını göster',archive);sourceToggle.type='button';sourceToggle.hidden=true;
 const archiveDetail=add('textarea','',archive);archiveDetail.readOnly=true;archiveDetail.rows=9;
 archiveDetail.setAttribute('aria-label','Geçmiş arşiv içeriği');archiveDetail.hidden=true;
 archiveDetail.style.width='100%';archiveDetail.style.maxWidth='100%';
 sourceToggle.addEventListener('click',()=>{
  if(sourceToggle.hidden||!c.active())return;
  archiveDetail.hidden=!archiveDetail.hidden;
  sourceToggle.textContent=archiveDetail.hidden?'Özgün metin kaynağını göster':'Özgün metin kaynağını gizle';
 });
 function clearArchiveDetail(){
  archiveDetail.value='';archiveDetail.hidden=true;archiveSafe.replaceChildren();archiveSafe.hidden=true;
  sourceToggle.hidden=true;sourceToggle.textContent='Özgün metin kaynağını göster';
 }
 let archiveKind=null,archiveOffset=0,archiveNext=null;
 function clearArchive(){
  archiveRows.replaceChildren();clearArchiveDetail();
  archiveKind=null;archiveOffset=0;archiveNext=null;previous.disabled=true;next.disabled=true;
 }
 async function archiveList(kind,offset=0){
  archiveRows.replaceChildren();clearArchiveDetail();
  archiveKind=null;archiveNext=null;previous.disabled=true;next.disabled=true;
  const r=kind==='games'?await c.historyGames({offset,limit:25}):await c.historyReports({offset,limit:25});
  if(closed||!c.active())return;
  const rows=r[kind];
  archiveKind=kind;archiveOffset=offset;archiveNext=r.next_offset;
  previous.disabled=offset===0;next.disabled=archiveNext===null;
  listMessage(archiveRows,rows.length?String(offset+1)+'–'+String(offset+rows.length)+' kayıt':'Bu sayfada geçmiş kayıt yok.');
  for(const row of rows){
   const name=kind==='games'?(row.game_title||'Oyun'):(row.report_type||'Rapor');
   const when=row.created_at?new Date(row.created_at).toLocaleDateString('tr-TR',{timeZone:'Europe/Istanbul'}):'';
   const label=[name,kind==='games'?row.result:null,when,role==='teacher'?'Öğrenci: '+row.student_id:null].filter(Boolean).join(' · ');
   const b=add('button',label,archiveRows);b.type='button';b.style.display='block';b.style.maxWidth='100%';
   b.addEventListener('click',()=>run(async()=>{
    clearArchiveDetail();
    if(kind==='games'){
     const game=await c.historyGame(row.game_id);
     if(closed||!c.active())return;
     archiveDetail.value=game.pgn;archiveDetail.hidden=false;
     show('Geçmiş PGN salt okunur. Bu kayıt yeni rapor kuyruğuna bağlanmaz.');
    }else{
     const source=await c.historyReportSource(row.report_id);
     if(closed||!c.active())return;
     archiveDetail.value=source;
     renderArchiveReport(source,archiveSafe);archiveSafe.hidden=false;sourceToggle.hidden=false;
     show('Geçmiş raporun güvenli görünümü. Özgün tasarım, bağlantılar, görseller ve etkileşimli öğeler çalıştırılmaz.');
    }
   }));
  }
 }
 oldGames.addEventListener('click',()=>run(()=>archiveList('games')));
 oldReports.addEventListener('click',()=>run(()=>archiveList('reports')));
 previous.addEventListener('click',()=>run(()=>archiveKind?archiveList(archiveKind,Math.max(0,archiveOffset-25)):undefined));
 next.addEventListener('click',()=>run(()=>archiveKind&&archiveNext!==null?archiveList(archiveKind,archiveNext):undefined));
 async function list(){
  if(role==='student'){
   const response=await c.reports();const games=await c.games();data.replaceChildren();
   add('h4','Kesinti sırasında kaydedilen oyunlar',data);
   listMessage(data,(games.games||[]).length+' oyun yedek kuyrukta.');
   add('h4','Kendi yedek raporlarım',data);
   for(const r of response.reports||[])listMessage(data,r.note??'Bu rapor biçimi desteklenmiyor.');
   if(!(response.reports||[]).length)listMessage(data,'Henüz yedek rapor yok.');
   return;
  }
  const g=await c.games();data.replaceChildren();selection=null;pgnView.value="";note.value="";
  add('h4','Yetkili yedek oyunlar',data);
  for(const row of g.games||[]){
   const b=add('button','Oyunu aç · '+(row.queued_at?new Date(row.queued_at).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'}):'')+' · '+String(row.student_name||row.student_id),data);
   b.type='button';b.addEventListener('click',()=>run(async()=>{
    const r=await c.detail(row.game_id);if(r.game?.game_id!==row.game_id)throw Error('invalid_game');
    selection=r.game;note.value='';pgnView.value=r.game.pgn;show('Oyun seçildi. Rapor yalnızca bu oyuna bağlanacak.');
   }));
  }
  if(!(g.games||[]).length)listMessage(data,'Yedek kuyrukta yetkili oyun bulunamadı.');
 }
 if(role==='student'){
  const pgn=add('textarea','',ops);pgn.rows=5;pgn.placeholder='PGN metnini yapıştırın veya PGN dosyası seçin';pgn.setAttribute('aria-label','Yedek PGN');privateInputs.push(pgn);
  const file=add('input','',ops);file.type='file';file.accept='.pgn,text/plain';privateInputs.push(file);
  file.addEventListener('change',()=>run(async()=>{const f=file.files?.[0];if(!f)return;if(f.size>60000)throw Error('pgn_size');pgn.value=await f.text()}));
  const copy=add('button','Açık tahtadaki PGN’yi al',ops);copy.type='button';
  copy.addEventListener('click',()=>run(async()=>{
   // Never unlock main V4 or read a previous account's board while the primary gate is locked.
   if(window.v4GateOpen?.()!==true||typeof window.pgn!=='function')throw Error('primary_board_locked');
   pgn.value=window.pgn();
  }));
  const send=add('button','Oyunu yedek kuyruğa gönder',ops);send.type='button';
  if(readOnly){pgn.disabled=true;file.disabled=true;copy.disabled=true;send.disabled=true;add('p','Salt okunur yedek: yeni PGN gönderilemez. Oyun dosyanızı ana sistem dönene kadar saklayın.',ops);}
  send.addEventListener('click',()=>run(async()=>{
   if(readOnly)throw Error('shared_write_unavailable');
   if(!pgn.value.trim()||new TextEncoder().encode(pgn.value).length>60000)throw Error('invalid_pgn');
   if(!confirm('Bu oyunu mevcut yedek öğrenci hesabınızla göndermek istiyor musunuz?'))return;
   const r=await c.submit(pgn.value);
   if(!['queued','already_queued','already_in_snapshot'].includes(r.status)||typeof r.game_id!=='string')throw Error('unverified_ack');
   show(r.status==='already_in_snapshot'?'Oyun mevcut D1 yedeğinde bulundu; yeni kayıt oluşturulmadı.':'Oyun yedek kuyrukta; ana sunucu aktarımı bekliyor.');
   await list();
  }));
 }else{
  var pgnView=add('textarea','',ops);pgnView.rows=6;pgnView.readOnly=true;pgnView.setAttribute('aria-label','Seçilen yedek PGN');privateInputs.push(pgnView);
  const open=add('button','Seçili oyunu analiz tahtasına aktar',ops);open.type='button';
  open.addEventListener('click',()=>run(async()=>{
   if(!selection||typeof window.afaydinBackupOpenBoard!=='function')throw Error('missing_game');
   if(window.afaydinBackupOpenBoard(selection.pgn)!==true)return;
   show(readOnly?'Oyun analiz tahtasına aktarıldı. Yedek rapor gönderimi kapalı.':'Oyun analiz tahtasına aktarıldı. Yedek rapor yalnızca seçilen oyun için gönderilir.');
  }));
  var note=add('textarea','',ops);note.rows=5;note.placeholder='Öğrenciye gönderilecek düz metin rapor';note.setAttribute('aria-label','Yedek analiz raporu');privateInputs.push(note);
  const send=add('button','Raporu yedek kuyruğa gönder',ops);send.type='button';
  if(readOnly){note.disabled=true;send.disabled=true;add('p','Salt okunur yedek: yeni rapor gönderimi kapalı. Mevcut raporlar korunur.',ops);}
  send.addEventListener('click',()=>run(async()=>{
   if(readOnly)throw Error('shared_write_unavailable');
   if(!selection||!note.value.trim())throw Error('missing_report');
   if(!confirm('Bu rapor seçili öğrenci oyununa gönderilecek. Onaylıyor musunuz?'))return;
   const r=await c.publish(selection.game_id,note.value);
   if(!['queued','already_queued'].includes(r.status)||r.game_id!==selection.game_id)throw Error('unverified_ack');
   show('Rapor yedek kuyrukta; öğrenci kendi raporunu okuyabilir. Ana sunucu aktarımı bekliyor.');
  }));
 }
 const interval=setInterval(()=>{if(document.visibilityState==='visible'||c.active())void check()},60000);
 const wake=()=>{if(document.visibilityState==='visible')void check()};
 document.addEventListener('visibilitychange',wake);
 window.addEventListener('online',wake);
 window.addEventListener('pagehide',()=>{closed=true;clearInterval(interval);document.removeEventListener('visibilitychange',wake);window.removeEventListener('online',wake);reset();void c.logout()},{once:true});
 updateBusy();void check();
}

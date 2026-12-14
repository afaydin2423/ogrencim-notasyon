const openingFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const skills = [0, 4, 9, 15, 20];
const thinkTimes = [100, 180, 320, 500, 850];
const element = id => document.getElementById(id);
let game, worker, selected, reviewPly, turnStarted, engineTimer, moveTimer;
let positions = [parseFen(openingFen)];

function ownerKey(){
 try{
  if(parent===window||!parent.int26isLoggedIn?.())return '';
  const u=parent.document.getElementById('int26user')?.value.trim();
  return u?encodeURIComponent(u):'';
 }catch{return ''}
}
const owner=ownerKey();
const prefix='v4.chess.2.'+(owner?'student:'+owner:'guest')+'.';
const gameKey=prefix+'active';
const archivePrefix=prefix+'done.';
const store=()=>owner?localStorage:sessionStorage;
const idForGame=()=>crypto.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2);
let pending=null, audio, sound=true;
try{sound=localStorage.getItem('v4.chess.audio')!=='off'}catch{}
function soundLabel(){
 element('audioSwitch').textContent=sound?'Ses açık':'Ses kapalı';
 element('audioSwitch').setAttribute('aria-pressed',String(sound));
}
function enableAudio(){
 if(!sound)return;
 try{audio??=new (window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume().catch(()=>{})}catch{}
}
const knockSounds=[];
function playTone(capture){
 if(!sound||!audio)return;
 try{
  const k=capture?1:0;
  if(!knockSounds[k]){
   const rate=audio.sampleRate;
   const buffer=audio.createBuffer(1,Math.ceil(.24*rate),rate);
   const samples=buffer.getChannelData(0);
   for(const [delay,pitch,level] of [[0,1.12,.32],[.096,capture ? .79:.95,capture ? .59:.44]]){
    let noise=0;
    for(let i=0;i<rate*.13;i++){
     const t=i/rate,a=2*Math.PI*pitch*t;
     noise=noise*.32+(Math.random()-.5)*1.36;
     const wood=.54*Math.sin(425*a)*Math.exp(-64*t)+.39*Math.sin(941*a)*Math.exp(-105*t)+.22*Math.sin(1820*a)*Math.exp(-170*t);
     samples[i+Math.round(delay*rate)]+=level*Math.min(1,t*3000)*(wood+.82*noise*Math.exp(-330*t));
    }
   }
   knockSounds[k]=buffer;
  }
  const source=audio.createBufferSource();
  source.buffer=knockSounds[k];source.connect(audio.destination);source.start();
 }catch{}
}
element('audioSwitch').onclick=()=>{
 sound=!sound;soundLabel();enableAudio();playTone(false);
 try{localStorage.setItem('v4.chess.audio',sound?'on':'off')}catch{}
};
soundLabel();
const scopeText=owner?'Bu tarayıcıda, bu site adresinde saklanır.':'Misafir maçları yalnızca bu sekmede saklanır.';
element('saveNotice').textContent=owner?'':scopeText;
function warnSave(){element('saveNotice').textContent='Kayıt yapılamadı. Maç bitince PGN indir.'}
function outcomeName(g){
 return g.result==='1/2-1/2'?'Berabere':(g.result==='1-0')===(g.student==='w')?'Kazandın!':'Kaybettin';
}
const meta=g=>'Seviye '+g.level+' · '+g.minutes+'+'+g.increment+' · '+(g.student==='w'?'Beyaz':'Siyah');
function readFinished(id){
 try{return JSON.parse(store().getItem(archivePrefix+id))}catch{return null}
}
function persist(g){
 try{
  if(readFinished(g.id)?.sent)g.sent=true;
  store().setItem(archivePrefix+g.id,JSON.stringify(g));return true;
 }catch{warnSave();return false}
}
function showResult(saved){
 element('resultTitle').textContent=outcomeName(game);
 element('reason').textContent=game.reason+' · '+game.result;
 element('resultMeta').textContent=meta(game);
 element('savedInfo').textContent=(saved?'Maçlarım’a kaydedildi. '+scopeText:'Kayıt yapılamadı. PGN indir.')+
 (!owner?' Göndermek için maçtan önce V4 ana sayfasında giriş yap.':'');
 element('sendNow').hidden=element('sendComputerGame').hidden||game.sent===true;
 element('outcome').showModal();
}
function refreshSend(){
 const g=game;
 const actions=element('resign').parentElement;
 if(actions){
  const anchor=g?.result?element('summaryBox'):form.querySelector('button[type=submit]');
  if(anchor.nextElementSibling!==actions)anchor.after(actions);
 }
 element('summaryBox').hidden=!g?.result;
 element('sendComputerGame').disabled=!!pending||!!g?.sent;
 element('sendComputerGame').textContent=g?.sent?'✓ Antrenöre gönderildi':pending?'Gönderiliyor…':'Antrenöre Gönder';
 if(g?.result){
  element('summaryText').textContent=outcomeName(g)+' · '+g.result;
  element('sentLabel').textContent=meta(g);
 }
 element('historyBtn').disabled=matchActive()||!!pending;
 element('rematch').disabled=!!pending;
}
function openRecord(g){
 if(matchActive()||pending)return;
 try{
  const list=[parseFen(openingFen),...g.moves.map(m=>parseFen(m.fen))];
  game=g;positions=list;reviewPly=selected=turnStarted=undefined;
  status.textContent=g.reason;renderMatch();element('archive').close();
  window.scrollTo(0,0);
 }catch{element('archiveInfo').textContent='Bu kayıt açılamadı.'}
}
element('historyBtn').onclick=()=>{
 if(owner!==ownerKey()){status.textContent='Hesap değişti. Maç ekranını yeniden aç.';return}
 const list=element('records');list.replaceChildren();
 const games=[];
 try{
  const db=store();
  for(let i=0;i<db.length;i++){
   const key=db.key(i);
   if(key?.startsWith(archivePrefix)){
    const g=readFinished(key.slice(archivePrefix.length));
    if(g?.result&&Array.isArray(g.moves))games.push(g);
   }
  }
 }catch{warnSave()}
 element('archiveInfo').textContent=(games.length?'İncelemek için bir maç seç. ':'Henüz bitmiş maçın yok. ')+scopeText;
 for(const g of games.sort((a,b)=>b.ended-a.ended)){
  const btn=document.createElement('button'),info=document.createElement('span');
  btn.type='button';btn.textContent=outcomeName(g)+' · '+g.result;
  info.textContent=new Date(g.ended).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',dateStyle:'short',timeStyle:'short'})+' · '+meta(g)+(g.sent?' · ✓ Antrenöre gönderildi':'');
  btn.append(info);btn.onclick=()=>openRecord(g);list.append(btn);
 }
 element('archive').showModal();
};
element('guideBtn').onclick=()=>element('guide').showModal();
for(const btn of document.querySelectorAll('[data-dismiss]'))btn.onclick=()=>btn.closest('dialog').close();
element('sendNow').onclick=()=>{element('outcome').close();element('sendComputerGame').click();element('sendComputerGame').scrollIntoView({block:'nearest'})};
element('pgnNow').onclick=()=>element('downloadGame').click();

function matchActive() {
 return Boolean(game && !game.result);
}
function readGame() {
 try { return JSON.parse(store().getItem(gameKey)); }
 catch { return null; }
}
function saveGame() {
 try {
  if (!matchActive()) {
   if(game?.result && readGame()?.id===game.id)store().removeItem(gameKey);
   return;
  }
  const clocks = {...game.clocks};
  clocks[positions.at(-1).turn] = remaining(positions.at(-1).turn);
  store().setItem(gameKey, JSON.stringify({...game, clocks}));
 } catch {warnSave()}
}
function remaining(color) {
 if (!game) return 0;
 return Math.max(0, game.clocks[color] - (matchActive() && turnStarted !== undefined &&
  positions.at(-1).turn === color ? performance.now() - turnStarted : 0));
}
function showClock(ms) {
 const seconds = Math.ceil(ms / 1000);
 return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function renderClocks() {
 if (!game) return;
 const opponent = game.student === 'w' ? 'b' : 'w';
 element('computerClock').textContent = showClock(remaining(opponent));
 element('studentClock').textContent = showClock(remaining(game.student));
}
let drag;
function dropCell(e){
 const b=board.getBoundingClientRect();
 let y=Math.floor((e.clientY-b.top)*8/b.height),x=Math.floor((e.clientX-b.left)*8/b.width);
 if(x<0||x>7||y<0||y>7)return null;
 const cell=board.children[y*8+x];
 return game.student==='b'?{r:7-y,c:7-x,cell}:{r:y,c:x,cell};
}
function cancelDrag(){
 const d=drag;
 if(!d)return;
 drag=undefined;
 d.target?.classList.remove('drop-cell');
 d.button.classList.remove('lifting');
 d.icon.style.transform='';
 if(d.button.hasPointerCapture(d.id))d.button.releasePointerCapture(d.id);
}
function makeDraggable(button,r,c){
 button.classList.add('movable');
 let suppress=false;
 button.onclick=e=>{
  if(!suppress||e.detail===0)selectSquare(r,c);
  suppress=false;
 };
 button.oncontextmenu=e=>{if(drag)e.preventDefault()};
 button.onpointerdown=e=>{
  if(e.button!==0||e.isPrimary===false||drag||!matchActive()||turnStarted===undefined)return;
  suppress=false;enableAudio();
  const icon=button.querySelector('.piece');
  if(!icon)return;
  const rect=button.getBoundingClientRect();
  button.setPointerCapture(e.pointerId);
  drag={button,icon,id:e.pointerId,x:e.clientX,y:e.clientY,cx:rect.left+rect.width/2,cy:rect.top+rect.height/2};
 };
 button.onpointermove=e=>{
  const d=drag;
  if(!d||d.id!==e.pointerId)return;
  if(!d.moving&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)return;
  d.moving=suppress=true;
  button.classList.add('lifting');
  const lift=e.pointerType==='touch'?Math.min(26,button.clientHeight*.5):0;
  d.icon.style.transform='translate('+(e.clientX-d.cx)+'px,'+(e.clientY-d.cy-lift)+'px) scale(1.1)';
  d.target?.classList.remove('drop-cell');
  d.target=dropCell(e)?.cell;
  d.target?.classList.add('drop-cell');
 };
 button.onpointerup=e=>{
  const d=drag;
  if(!d||d.id!==e.pointerId)return;
  const dest=dropCell(e);
  cancelDrag();
  if(!d.moving)return;
  e.preventDefault();
  if(!dest||!matchActive())return;
  if(!legal(positions.at(-1),r,c).some(m=>m.y===dest.r&&m.x===dest.c))return;
  selected={r,c};selectSquare(dest.r,dest.c);
 };
 button.onpointercancel=button.onlostpointercapture=e=>{if(drag?.id===e.pointerId)cancelDrag()};
}
window.addEventListener('blur',cancelDrag);
window.addEventListener('resize',cancelDrag);

function renderBoard() {
 cancelDrag();
 board.replaceChildren();
 const position = positions[reviewPly ?? positions.length - 1];
 const flipped = game ? game.student === 'b' : fields.color.value === 'Siyah';
 for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
  const r = flipped ? 7-row : row, c = flipped ? 7-col : col;
  const square = document.createElement('button');
  square.type = 'button';
  square.className = 'sq' + ((row+col)%2 ? ' dark' : '') + (selected?.r===r&&selected.c===c?' pick':'');
  square.setAttribute('aria-label', sq(r,c));
  const last=game?.moves[(reviewPly??positions.length-1)-1];
  if(last?.from===sq(r,c)||last?.to===sq(r,c))square.className+=' last';
  const piece = position.b[r][c];
  if (piece) square.innerHTML = '<svg class="piece" viewBox="0 0 50 50" aria-hidden="true"><use href="#mp'+piece+'"></use></svg>';
  if (!col) square.insertAdjacentHTML('beforeend','<span class="rank">'+(8-r)+'</span>');
  if (row===7) square.insertAdjacentHTML('beforeend','<span class="file">'+files[c]+'</span>');
  square.onclick = () => selectSquare(r,c);
  if(matchActive()&&position.turn===game.student&&piece&&side(piece)===game.student)makeDraggable(square,r,c);
  board.append(square);
 }
}
function renderMatch() {
 renderBoard();
 renderClocks();
 const active = matchActive();
 element('turnLabel').textContent = active ? (positions.at(-1).turn===game.student ? 'Sıra sende' : 'Bilgisayar düşünüyor') : game?.result || 'Maç başlamadı';
 element('resign').hidden = !active;
 element('resumeMatch').hidden = active || !readGame();
 element('rematch').hidden = active || !game;
 element('sendComputerGame').hidden = window.parent===window || !owner || !game?.result || !game.moves.length;
 for (const id of ['downloadGame','prevMove','nextMove']) element(id).hidden = !game?.result;
 element('prevMove').disabled = (reviewPly ?? positions.length-1) === 0;
 element('nextMove').disabled = (reviewPly ?? positions.length-1) === positions.length-1;
 element('moves').textContent = game ? moveText() : '';
 refreshSend();
}
function stopEngine() {
 clearTimeout(moveTimer);
 moveTimer=undefined;
 clearTimeout(engineTimer);
 worker?.terminate();
 worker = undefined;
}
function finish(result, reason) {
 if (!matchActive()) return;
 const sideToMove = positions.at(-1).turn;
 game.clocks[sideToMove] = remaining(sideToMove);
 game.result = result;game.ended=Date.now();game.reason=reason;selected=undefined;
 const stored=persist(game);
 status.textContent = reason;
 stopEngine();
 saveGame();
 renderMatch();showResult(stored);
}
function selectSquare(r,c) {
 if (!matchActive() || turnStarted === undefined || positions.at(-1).turn !== game.student) return;
 const p = positions.at(-1);
 const moves = selected ? legal(p,selected.r,selected.c) : [];
 const move = moves.find(m=>m.y===r&&m.x===c);
 if (move) {
  let promotion = 'q';
  if (p.b[move.r][move.c].toLowerCase()==='p' && (r===0||r===7)) {
   const value = prompt('Terfi taşı: V (vezir), K (kale), F (fil), A (at)', 'V');
   if (value === null) return;
   promotion = {v:'q',k:'r',f:'b',a:'n'}[value.trim().toLowerCase()];
   if (!promotion) { status.textContent='V, K, F veya A gir.'; return; }
  }
  playMove(move,promotion);
 } else {
  selected = p.b[r][c] && side(p.b[r][c])===p.turn ? {r,c} : undefined;
  renderBoard();
 }
}
function playMove(move,promo='q') {
 const p = positions.at(-1);
 const time = remaining(p.turn);
 if (!time) { tick(); return; }
 game.clocks[p.turn] = time + game.increment*1000;
 const next = execute(p,move,promo);
 playTone(!!p.b[move.y][move.x]||move.special==='ep');
 game.moves.push({from:sq(move.r,move.c),to:sq(move.y,move.x),san:san(p,move,promo),fen:fen(next)});
 positions.push(next);
 turnStarted = performance.now();
 selected = undefined;
 if (!allLegal(next).length) {
  finish(inCheck(next,next.turn) ? (next.turn==='w'?'0-1':'1-0') : '1/2-1/2',
   inCheck(next,next.turn) ? 'Şah mat.' : 'Pat.');
  return;
 }
 const count = positions.filter(position=>fen(position).split(' ').slice(0,4).join(' ')===fen(next).split(' ').slice(0,4).join(' ')).length;
 const material = next.b.flat().filter(Boolean);
 const minor = material.filter(piece=>/[bn]/i.test(piece));
 const kingsAndMinor = material.every(piece=>/[kbn]/i.test(piece));
 const bishopSquares = next.b.flatMap((row,r)=>row.flatMap((piece,c)=>/^[bB]$/.test(piece||'')?[(r+c)%2]:[]));
 const insufficient = kingsAndMinor&&(minor.length<=1||
  (minor.length===bishopSquares.length&&new Set(bishopSquares).size===1));
 if (insufficient || count>=3 || Number(fen(next).split(' ')[4])>=100) {
  finish('1/2-1/2',insufficient?'Mat için yeterli taş yok.':count>=3?'Konum üç kez tekrarlandı.':'Elli hamle kuralı.');
  return;
 }
 saveGame();
 renderMatch();
 requestEngineMove();
}
function tick() {
 if (!matchActive()||turnStarted===undefined) return;
 const turn = positions.at(-1).turn;
 if (!remaining(turn)) finish(turn==='w'?'0-1':'1-0',turn===game.student?'Süren doldu.':'Bilgisayarın süresi doldu.');
 else renderClocks();
}
function requestEngineMove() {
 if (!worker || !matchActive() || positions.at(-1).turn===game.student) return;
 worker.postMessage('position fen '+fen(positions.at(-1)));
 worker.postMessage('go movetime '+Math.max(1,Math.min(thinkTimes[game.level-1],Math.floor(remaining(positions.at(-1).turn)-20))));
}
function startEngine() {
 status.textContent = 'Stockfish hazırlanıyor…';
 const failure = () => {
  saveGame();
  stopEngine();
  game=undefined;
  turnStarted=undefined;
  positions=[parseFen(openingFen)];
  status.textContent = 'Motor yüklenemedi. Sayfayı yerel bir HTTP sunucusundan açıp Maça Devam Et’i seç.';
  renderMatch();
 };
 try { worker = new Worker('engine/stockfish-19-lite-single.js'); }
 catch { failure(); return; }
 engineTimer=setTimeout(failure,20000);
 worker.onerror=failure;
 worker.onmessage = ({data}) => {
  for (const line of String(data).split('\n').map(text=>text.trim())) {
   if (line==='uciok') {
    worker.postMessage('setoption name Skill Level value '+skills[game.level-1]);
    worker.postMessage('isready');
   } else if (line==='readyok') {
    clearTimeout(engineTimer);
    turnStarted=performance.now();
    status.textContent='';
    renderMatch();
    requestEngineMove();
   } else if (line.startsWith('bestmove ') && matchActive()) {
    const p=positions.at(-1);
    const uci=line.split(' ')[1];
    const move=allLegal(p).find(m=>sq(m.r,m.c)+sq(m.y,m.x)===uci.slice(0,4));
    if (p.turn===game.student||!move) { failure(); return; }
    if(moveTimer!==undefined)continue;
    const targetMs=1500+Math.floor(Math.random()*501);
    const wait=Math.max(0,Math.min(targetMs-(performance.now()-turnStarted),remaining(p.turn)-100));
    const currentWorker=worker;
    const commit=()=>{
     moveTimer=undefined;
     if(worker===currentWorker && matchActive() && positions.at(-1)===p && p.turn!==game.student)
      playMove(move,uci[4]||'q');
    };
    if(wait>0)moveTimer=setTimeout(commit,wait);
    else commit();
   }
  }
 };
 worker.postMessage('uci');
}
function startMatch(config, saved) {
 if(pending)return;
 if(owner!==ownerKey()){status.textContent='Hesap değişti. Maç ekranını yeniden aç.';return}
 if(!saved&&(matchActive()||readGame())&&!confirm('Yarım kalan maçın yerine yeni maç başlatılsın mı?'))return;
 enableAudio();window.scrollTo(0,0);
 stopEngine();
 selected=reviewPly=turnStarted=undefined;
 element('sendComputerGame').disabled=false;
 game=saved || {id:idForGame(),...config, clocks:{w:config.minutes*60000,b:config.minutes*60000},moves:[],result:null};

 positions=[parseFen(openingFen),...game.moves.map(move=>parseFen(move.fen))];
 saveGame();
 renderMatch();
 startEngine();
}
function moveText() {
 return game.moves.map((move,i)=>(i%2?'':(Math.floor(i/2)+1)+'. ')+move.san).join(' ');
}
form.addEventListener('submit',event=>{
 event.preventDefault();
 if (fields.tempo.value==='custom'&&(!fields.customMinutes.reportValidity()||!fields.customIncrement.reportValidity()))return;

 const [minutes,increment]=tempo();
 const color=fields.color.value;
 startMatch({level:Number(fields.level.value),minutes,increment,student:color==='Rastgele'?(Math.random()<.5?'w':'b'):color==='Siyah'?'b':'w'});
});
element('resumeMatch').onclick=()=>{const saved=readGame();if(saved)startMatch(null,saved);};
element('resign').onclick=()=>{if(confirm('Maçtan çekilmek istiyor musun?'))finish(game.student==='w'?'0-1':'1-0','Maçtan çekildin.');};
element('rematch').onclick=()=>startMatch({level:game.level,minutes:game.minutes,increment:game.increment,student:game.student==='w'?'b':'w'});
for(const [id,step] of [['prevMove',-1],['nextMove',1]])element(id).onclick=()=>{
 reviewPly=Math.max(0,Math.min(positions.length-1,(reviewPly??positions.length-1)+step));
 renderMatch();
};
function computerGamePgn(){
 const player=game.student==='w'?['Öğrenci','Stockfish']:['Stockfish','Öğrenci'];
 const tags={Event:'Bilgisayara karşı · Seviye '+game.level+' · '+game.minutes+'+'+game.increment,Round:'1',White:player[0],Black:player[1],Result:game.result,
  StudentColor:game.student==='w'?'White':'Black',TimeControl:game.minutes*60+'+'+game.increment,EngineLevel:String(game.level)};
 return Object.entries(tags).map(([k,v])=>'['+k+' "'+v+'"]').join('\n')+'\n\n'+moveText()+' '+game.result+'\n';
 }
element('downloadGame').onclick=()=>{
 const pgn=computerGamePgn();
 const url=URL.createObjectURL(new Blob([pgn],{type:'application/x-chess-pgn'}));
 const a=document.createElement('a');a.href=url;a.download='Bilgisayara_Karsi.pgn';a.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
};
element('sendComputerGame').onclick=()=>{
 if (!game?.result || !game.moves.length || window.parent===window||pending||game.sent)return;
 if(!owner||ownerKey()!==owner){status.textContent='Maçtan önce öğrenci girişi gerekli. Bu maçı PGN olarak indirebilirsin.';return}
 if(readFinished(game.id)?.sent){game.sent=true;refreshSend();return}
 pending=game;refreshSend();status.textContent='Gönderiliyor…';
 element('sendComputerGame').disabled=true;
 window.parent.postMessage({type:'v4-computer-game-send',pgn:computerGamePgn()},location.origin);
};
window.addEventListener('message',event=>{
 if(event.source!==window.parent||event.origin!==location.origin||event.data?.type!=='v4-computer-game-result')return;
 if(!pending)return;
 const sentGame=pending;pending=null;
 if(event.data.ok===true){sentGame.sent=true;persist(sentGame)}
 refreshSend();
 status.textContent=event.data.message;
 if(!event.data.ok)status.scrollIntoView({block:'nearest'});
});
window.addEventListener('pagehide',saveGame);
window.addEventListener('storage',e=>{
 if(game?.result&&e.key===archivePrefix+game.id&&readFinished(game.id)?.sent){game.sent=true;refreshSend()}
});
setInterval(tick,100);
renderMatch();

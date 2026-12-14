const openingFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const gameKey = 'v4-computer-match-v1';
const skills = [0, 4, 9, 15, 20];
const thinkTimes = [100, 180, 320, 500, 850];
const element = id => document.getElementById(id);
let game, worker, selected, reviewPly, turnStarted, engineTimer;
let positions = [parseFen(openingFen)];

function matchActive() {
 return Boolean(game && !game.result);
}
function readGame() {
 try { return JSON.parse(localStorage.getItem(gameKey)); }
 catch { return null; }
}
function saveGame() {
 try {
  if (!matchActive()) {
   localStorage.removeItem(gameKey);
   return;
  }
  const clocks = {...game.clocks};
  clocks[positions.at(-1).turn] = remaining(positions.at(-1).turn);
  localStorage.setItem(gameKey, JSON.stringify({...game, clocks}));
 } catch {}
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
function renderBoard() {
 board.replaceChildren();
 const position = positions[reviewPly ?? positions.length - 1];
 const flipped = game ? game.student === 'b' : fields.color.value === 'Siyah';
 for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
  const r = flipped ? 7-row : row, c = flipped ? 7-col : col;
  const square = document.createElement('button');
  square.type = 'button';
  square.className = 'sq' + ((row+col)%2 ? ' dark' : '') + (selected?.r===r&&selected.c===c?' pick':'');
  square.setAttribute('aria-label', sq(r,c));
  const piece = position.b[r][c];
  if (piece) square.innerHTML = '<svg class="piece" viewBox="0 0 50 50" aria-hidden="true"><use href="#mp'+piece+'"></use></svg>';
  if (!col) square.insertAdjacentHTML('beforeend','<span class="rank">'+(8-r)+'</span>');
  if (row===7) square.insertAdjacentHTML('beforeend','<span class="file">'+files[c]+'</span>');
  square.onclick = () => selectSquare(r,c);
  board.append(square);
 }
}
function renderMatch() {
 renderBoard();
 renderClocks();
 const active = matchActive();
 element('turnLabel').textContent = active ? (positions.at(-1).turn===game.student ? 'Sıra sende' : 'Bilgisayar düşünüyor') : game?.result || 'Maç başlamadı';
 element('resign').hidden = !active;
 element('resumeMatch').hidden = !!game || !readGame();
 element('rematch').hidden = active || !game;
 element('sendComputerGame').hidden = window.parent===window || !game?.result || !game.moves.length;
 for (const id of ['downloadGame','prevMove','nextMove']) element(id).hidden = !game?.result;
 element('prevMove').disabled = (reviewPly ?? positions.length-1) === 0;
 element('nextMove').disabled = (reviewPly ?? positions.length-1) === positions.length-1;
 element('moves').textContent = game ? moveText() : '';
}
function stopEngine() {
 clearTimeout(engineTimer);
 worker?.terminate();
 worker = undefined;
}
function finish(result, reason) {
 if (!matchActive()) return;
 const sideToMove = positions.at(-1).turn;
 game.clocks[sideToMove] = remaining(sideToMove);
 game.result = result;
 status.textContent = reason;
 stopEngine();
 saveGame();
 renderMatch();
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
 game.moves.push({san:san(p,move,promo),fen:fen(next)});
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
    playMove(move,uci[4]||'q');
   }
  }
 };
 worker.postMessage('uci');
}
function startMatch(config, saved) {
 stopEngine();
 selected=reviewPly=turnStarted=undefined;
 element('sendComputerGame').disabled=false;
 game=saved || {...config, clocks:{w:config.minutes*60000,b:config.minutes*60000},moves:[],result:null};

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
 if ((matchActive()||(!game&&readGame()))&&!confirm('Yarım kalan maçın yerine yeni maç başlatılsın mı?'))return;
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
 if (!game?.result || !game.moves.length || window.parent===window)return;
 element('sendComputerGame').disabled=true;
 window.parent.postMessage({type:'v4-computer-game-send',pgn:computerGamePgn()},location.origin);
};
window.addEventListener('message',event=>{
 if(event.source!==window.parent||event.origin!==location.origin||event.data?.type!=='v4-computer-game-result')return;
 element('sendComputerGame').disabled=event.data.ok===true;
 status.textContent=event.data.message;
});
window.addEventListener('pagehide',saveGame);
setInterval(tick,100);
renderMatch();

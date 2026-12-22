// Later wired inside the original app's authenticated primary closure.
// primaryRequest MUST use fixed primary origin, role and its current main token only.
// backupPlan and acknowledge use ONLY a signed, short-lived primary identity proof.
// No credentials or primary bearer are accepted by the backup API.
// Same canonical game identity as the active Supabase A63 service; only browser Web Crypto is used.
function readSubmission(pgn) {
  const tags = new Map();
  let mainline = pgn.replace(/^\s*\[([A-Za-z][A-Za-z0-9]*)\s+"([^"\r\n]*)"\]\s*$/gm, (_, key, value) => {
    tags.set(key, value.trim());
    return '';
  }).replace(/\{[^}]*\}|;[^\r\n]*/g,' ');
  const title = tags.get('Event');
  const round = tags.get('Round');
  const color = tags.get('StudentColor');
  if (!title || !/^[1-9]\d*$/.test(round || '') || !Number.isSafeInteger(Number(round)) ||
      !['White','Black'].includes(color)) return {error:'missing_game_details'};

  // Ignore analysis variations and annotations.
  let depth = 0;
  let movesOnly = '';
  for (const ch of mainline) {
    if (ch === '(') depth++;
    else if (ch === ')' && depth) depth--;
    else if (!depth) movesOnly += ch;
  }
  const chessMove = /^(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=?[QRBN])?|(?:O|0)-(?:O|0)(?:-(?:O|0))?)[+#]?[!?]*$/;
  const moves = movesOnly.replace(/\d+\.(?:\.\.)?|\$\d+/g,' ').trim().split(/\s+/)
    .filter(move => chessMove.test(move))
    .map(move => move.replace(/[+#?!]+$/,'').replace(/0/g,'O').replace('=',''));
  if (!moves.length) return {error:'missing_game_moves'};
  const tournament = title.normalize('NFKC').replace(/\s+/g,' ').toLocaleLowerCase('tr-TR');
  const position = (tags.get('FEN') || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -')
    .split(/\s+/).slice(0,4).join(' ');
  return {identity:JSON.stringify([tournament,round,color,position,moves])};
}
const enc=new TextEncoder();
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const id=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\x00-\x1f\x7f]/.test(v);
const proof=v=>typeof v==='string'&&v.length<=4096&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(v);
async function fingerprint(pgn){
 if(typeof pgn!=='string'||!pgn.trim()||pgn.includes('\0')||enc.encode(pgn).length>60000||enc.encode(JSON.stringify({pgn})).length>70000)throw Error('invalid_item');
 const {identity}=readSubmission(pgn);if(!identity)throw Error('invalid_item');
 const b=await crypto.subtle.digest('SHA-256',enc.encode(identity));
 return Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
}
function canonicalReport(s){
 if(typeof s!=='string'||enc.encode(s).length>220000)return false;
 const start='<!doctype html><html lang="tr"><meta charset="utf-8"><title>Analiz Raporu</title><h1>Analiz Raporu</h1><p>',end='</p></html>';
 if(!s.startsWith(start)||!s.endsWith(end))return false;
 const note=s.slice(start.length,-end.length).replaceAll('<br>','\n').replaceAll('&gt;','>').replaceAll('&lt;','<').replaceAll('&amp;','&');
 if(!note.trim()||note.length>12000||note.includes('\0'))return false;
 const encoded=note.trim().replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/\r?\n/g,'<br>');
 return start+encoded+end===s;
}
export async function reconcileBatch(role,{primaryRequest,backupPlan,acknowledge,check,stillSamePrimarySession}){
 if(!['student','teacher'].includes(role))throw Error('invalid_role');
 let confirmed=0;
 const guard=()=>{if(!stillSamePrimarySession())throw Error('session_changed')};
 guard();
 if(await check()!=='primary_healthy')throw Error('primary_unavailable');
 guard();
 const who=await primaryRequest('GET','/api/v1/backup-sync/proof?kind=identity');
 if(!who||who.role!==role||!proof(who.receipt)||!id(who.account_id)||(role==='student'?!id(who.student_id):who.student_id!==null)||!stillSamePrimarySession())throw Error('primary_identity_mismatch');
 const plan=await backupPlan(who.receipt,stillSamePrimarySession);
 guard();
 if(!plan||plan.role!==role||who?.role!==role||who.account_id!==plan.account_id||who.student_id!==plan.student_id||!who.receipt)throw Error('primary_identity_mismatch');
 if(!Array.isArray(plan.items)||plan.items.length>10)throw Error('invalid_plan');
 const ids=new Set(),targets=new Set();
 // Validate the ENTIRE plan before the first primary write, not halfway through.
 for(const x of plan.items){
  if(!uuid(x?.local_id)||ids.has(x.local_id)||!hex(x.fingerprint))throw Error('invalid_item');
  if(role==='student'){
   if(await fingerprint(x.pgn)!==x.fingerprint||targets.has(x.fingerprint))throw Error('invalid_item');
   targets.add(x.fingerprint);
  }else{
   if(!uuid(x.primary_game_id)||!id(x.student_id)||!canonicalReport(x.colored)||targets.has(x.primary_game_id))throw Error('invalid_item');
   targets.add(x.primary_game_id);
  }
  guard();ids.add(x.local_id);
 }
 const verify=async(kind,id)=>{
  if(!stillSamePrimarySession())throw Error('session_changed');
  const r=await primaryRequest('GET','/api/v1/backup-sync/proof?kind='+kind+'&id='+encodeURIComponent(id));
  if(!proof(r?.receipt))throw Error('receipt_missing');
  return r.receipt;
 };
 for(const item of plan.items){
  if(!stillSamePrimarySession()||await check()!=='primary_healthy')throw Error('session_or_primary_changed');
  guard();
  let id,kind;
  if(role==='student'){
   const res=await primaryRequest('POST','/api/v1/games',{pgn:item.pgn});
   if(!['submitted','already_submitted'].includes(res?.status)||!uuid(res.game_id))throw Error('primary_game_unverified');
   id=res.game_id;kind='game';
  }else if(role==='teacher'){
   id=item.primary_game_id;kind='report';
   const res=await primaryRequest('POST','/api/v1/teacher/reports/publish',{game_id:id,reports:{colored:item.colored}});
   if(res?.status!=='sent'&&res?.error!=='reports_already_sent')throw Error('primary_report_unverified');
  }else throw Error('invalid_role');
  const receipt=await verify(kind,id);
  // No local confirmation on HTTP status alone. The backup verifies signature + identities + hashes.
  guard();
  const a=await acknowledge({local_id:item.local_id,receipt},who.receipt,stillSamePrimarySession);
  guard();
  if(a?.status!=='confirmed'||a.local_id!==item.local_id||a.primary_game_id!==id)throw Error('acknowledgement_unverified');
  confirmed++;
 }
 return confirmed;
}

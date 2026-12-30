// Shared transport only, each app supplies one fixed role. Never handles primary bearer tokens.
// F10.55: F10.47 two-provider read-only policy. A status flag is not exclusive writer proof.
const BACKUP_BUSINESS_WRITE_ENABLED=false;
const PRIMARY='https://satranc-entegrasyon-canli-api.afaydin2423.workers.dev/api/v1/health';
const BACKUP='https://dyupamfuquxvpjyltvri.supabase.co/functions/v1/satranc-yedek-api/v65';
export function makeBackupClient(role,{enabled=false,fetcher=fetch,now=Date.now,delay=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 if(!['student','teacher'].includes(role))throw Error('invalid_role');
 let token=null,identity=null,expires=0,revision=0,busy=false,recoveryReady=false;
 const clear=()=>{token=null;identity=null;expires=0;revision++};
 const active=()=>Boolean(token&&now()<expires);
 async function fetchJson(url,{method='GET',payload,auth=null,proof=null,text=false}={}){
  const headers={Accept:text?'text/plain':'application/json',...(payload?{'Content-Type':'application/json'}:{}),...(auth?{Authorization:'Bearer '+auth}:proof?{Authorization:'Proof '+proof}:{})};
  const r=await fetcher(url,{method,headers,...(payload?{body:JSON.stringify(payload)}:{}),cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(10000)});
  let data;try{
   if(text&&r.ok){
    if(!/^text\/plain(?:;|$)/i.test(r.headers.get('content-type')||''))throw Error('invalid_history_source');
    const reader=r.body?.getReader(),chunks=[];let total=0;
    if(!reader)throw Error('invalid_history_source');
    for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>220000){await reader.cancel();throw Error('invalid_history_source')}chunks.push(value)}
    const bytes=new Uint8Array(total);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length}
    data=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    if(!data.trim())throw Error('invalid_history_source');
   }else data=await r.json();
  }catch{data=null}
  return {status:r.status,ok:r.ok,data};
 }
 async function check({recovery=false}={}){
  recoveryReady=false;
  if(!enabled)return 'disabled';
  // A local health request can fail due to CORS, so also require an independent server probe.
  let local='unknown';
  try{
   const r=await fetchJson(PRIMARY);if(r.ok&&r.data?.status==='ok'&&r.data?.service==='satranc-entegrasyon'&&r.data?.database==='schema_verified')local='healthy';
   else if([500,502,503,504].includes(r.status))local='unavailable';
  }catch{local='unavailable'}
  // Healthy everyday browsing must not consume paid/limited backup invocations.
  // Only an explicit recovery probe or a candidate outage needs the second server.
  if(local==='healthy'&&!recovery)return 'primary_healthy';
  if(local==='unknown'&&!recovery)return 'unknown';
  let b;try{b=await fetchJson(BACKUP+'/status')}catch{return local==='healthy'?'primary_healthy':'unknown'}
  if(!b.ok||b.data?.source!=='supabase'||b.data?.service!=='satranc-yedek-api'||b.data?.version!==65)return local==='healthy'?'primary_healthy':'unknown';
  if(local==='healthy'||b.data.primary==='healthy'){recoveryReady=local==='healthy'&&b.data.primary==='healthy'&&b.data.backup_ready===true;return 'primary_healthy';}
  return local==='unavailable'&&b.data.primary==='unavailable'&&b.data.backup_ready===true?'backup_available':'unknown';
 }
 async function confirmed(){if(await check()!=='backup_available')return false;await delay(1200);return await check()==='backup_available'}
 async function login(username,password,explicit){
  if(!enabled||explicit!==true||busy||active())throw Error('login_not_available');
  busy=true;const rev=revision;
  try{
   if(!await confirmed()||rev!==revision)throw Error('outage_not_confirmed');
   const r=await fetchJson(BACKUP+'/'+role+'/login',{method:'POST',payload:{username,password}});
   if(!r.ok)throw Error(r.status===401?'invalid_credentials':'backup_not_available');
   const d=r.data,t=Date.parse(d?.expires_at);
   if(rev!==revision||d?.source!=='supabase'||d.role!==role||!/^v65_[a-f0-9]{64}$/.test(d.access_token||'')||!Number.isFinite(t)||t<=now()||t>now()+900000||(role==='student'&&typeof d.student_id!=='string'))throw Error('invalid_backup_session');
   token=d.access_token;expires=t;identity={role,student_id:d.student_id??null,full_name:role==='student'?d.full_name??null:null};
   return {...identity};
  }finally{busy=false}
 }
 async function request(action,method='GET',payload,query='',text=false){
  if(!active()){clear();throw Error('session_expired')}
  if(method!=='GET'&&!BACKUP_BUSINESS_WRITE_ENABLED)throw Error('shared_write_unavailable');
  const current=token,rev=revision;
  if(method==='POST'&&action!=='sync'&&await check()!=='backup_available')throw Error('primary_recovery_or_backup_closed');
  if(rev!==revision||!active())throw Error('session_changed');
  const r=await fetchJson(BACKUP+'/'+role+'/'+action+query,{method,payload,auth:current,text});
  if(rev!==revision||!active())throw Error('session_changed');
  if([401,403].includes(r.status)){clear();throw Error('session_denied')}
  if(!r.ok)throw Error(r.status===409?'record_conflict':'backup_request_failed');
  if(text&&typeof r.data!=='string')throw Error('invalid_history_source');
  return r.data;
 }
 // Invalidate the local token and in-flight requests synchronously, even during another read.
 async function logout(){
  const t=token;clear();
  if(!t)return true;
  try{const r=await fetchJson(BACKUP+'/'+role+'/logout',{method:'POST',auth:t});return r.ok&&r.data?.status==='ok'}catch{return false}
 }
 async function syncRequest(proof,method='GET',payload,guard=()=>false){
  if(!BACKUP_BUSINESS_WRITE_ENABLED)throw Error('shared_write_unavailable');
  if(!enabled||typeof proof!=='string'||proof.length>4096||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(proof)||!guard()||await check()!=='primary_healthy'||!guard())throw Error('sync_unavailable');
  const r=await fetchJson(BACKUP+'/'+role+'/sync',{method,payload,proof});
  if(!r.ok)throw Error(r.status===409?'record_conflict':'sync_unavailable');
  return r.data;
 }
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);
 const archiveQuery=({id,offset=0,limit=25,student_id}={})=>{
  const q=new URLSearchParams();
  if(id!==undefined){if(!uuid(id))throw Error('invalid_history_request');q.set('id',id)}
  else{if(!Number.isSafeInteger(offset)||offset<0||offset>50000||!Number.isSafeInteger(limit)||limit<1||limit>50)throw Error('invalid_history_request');q.set('offset',String(offset));q.set('limit',String(limit))}
  if(student_id!==undefined){if(role!=='teacher'||typeof student_id!=='string'||!student_id||student_id.length>128||/[\x00-\x1f\x7f]/.test(student_id))throw Error('invalid_history_request');q.set('student_id',student_id)}
  return '?'+q.toString();
 };
 const archiveRow=(row,key)=>row&&row.source==='snapshot'&&uuid(row[key])&&typeof row.student_id==='string'&&row.student_id.length>0&&(role==='teacher'||row.student_id===identity?.student_id);
 async function archiveList(kind,options={}){
  const r=await request('history/'+kind,'GET',null,archiveQuery(options));
  const rows=r?.[kind],key=kind==='games'?'game_id':'report_id';
  const offset=options.offset??0,limit=options.limit??25;
  if(r?.scope!=='historical_archive'||!Array.isArray(rows)||rows.length>limit||!rows.every(row=>archiveRow(row,key))||!(r.next_offset===null||r.next_offset===offset+limit))throw Error('invalid_history_response');
  return r;
 }
 async function archiveGame(id){
  const r=await request('history/games','GET',null,archiveQuery({id}));
  if(r?.scope!=='historical_archive'||!archiveRow(r.game,'game_id')||r.game.game_id!==id||typeof r.game.pgn!=='string'||!r.game.pgn.trim()||new TextEncoder().encode(r.game.pgn).length>60000)throw Error('invalid_history_response');
  return r.game;
 }
 const archive={historyGames:options=>archiveList('games',options),historyReports:options=>archiveList('reports',options),historyGame:archiveGame,
  historyReportSource:id=>request('history/report-source','GET',null,archiveQuery({id}),true)};
 const base={...archive,check,recoveryReady:()=>BACKUP_BUSINESS_WRITE_ENABLED&&recoveryReady,businessWriteEnabled:()=>BACKUP_BUSINESS_WRITE_ENABLED,login,logout,active,identity:()=>active()?{...identity}:null,syncPlan:(proof,guard)=>syncRequest(proof,'GET',null,guard),acknowledge:(body,proof,guard)=>syncRequest(proof,'POST',body,guard)};
 if(role==='student')return {...base,
  submit:pgn=>request('games','POST',{pgn}),games:()=>request('games'),reports:()=>request('reports')};
 return {...base,
  games:()=>request('games'),detail:id=>request('games','GET',null,'?id='+encodeURIComponent(id)),publish:(game_id,note)=>request('reports','POST',{game_id,note})};
}

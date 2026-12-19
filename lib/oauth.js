// OAuth в системном браузере. Токены сохраняются главным процессом в Windows Credential Protection.
const crypto=require('node:crypto');const {ids,providers,scopes}=require('./providers');const {redirect:callbackRedirect}=require('./callback');
const rand=()=>crypto.randomBytes(32).toString('base64url');
async function json(url,o={}){const r=await fetch(url,{signal:AbortSignal.timeout(12000),...o});if(!r.ok){const e=Error('HTTP '+r.status+' · '+new URL(url).hostname);e.status=r.status;throw e}return r.json()}
const form=(url,p)=>json(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(p)});
function oauth(ctx){
  let pending=new Map();
  const redirect=service=>callbackRedirect(service).toString();
  const client=s=>ids[s]||String(ctx.cfg()[s]||'').trim();
  function start(service,secret=''){
    const c=ctx.cfg(),state=rand(),verify=rand(),client_id=client(service);
    if(!client_id)throw Error('Для OAuth нужен Client ID приложения / OAuth client ID');
    const uri=redirect(service),[authorize]=providers[service]||[];
    if(!authorize)throw Error('Service');
    const params={client_id,state,redirect_uri:uri,response_type:'code'};
    Object.assign(params,{scope:scopes(service,c).join(' '),code_challenge_method:'S256',code_challenge:crypto.createHash('sha256').update(verify).digest('base64url'),force_verify:'true'});
    pending.set(service,{state,client_id,secret:String(secret||''),verify,uri,until:Date.now()+600000});
    return authorize+'?'+new URLSearchParams(params);
  }
  async function profile(service,t,permissionList){
    let name={tw:'Twitch',yt:'YouTube',da:'DonationAlerts'}[service];
    try{
      if(service==='tw'){const v=await json('https://id.twitch.tv/oauth2/validate',{headers:{Authorization:'OAuth '+t.access_token}});name=v.login||v.user_name||name;permissionList=v.scopes||permissionList}
      else if(service==='yt'){const v=await json('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',{headers:{Authorization:'Bearer '+t.access_token}});name=v.items?.[0]?.snippet?.title||name}
      else if(service==='da'){const v=await json('https://www.donationalerts.com/api/v1/user',{headers:{Authorization:'Bearer '+t.access_token}});name=v.data?.name||v.data?.username||name}
    }catch{}
    return {name,permissions:Array.isArray(permissionList)?permissionList:String(permissionList||'').split(/[\s,]+/).filter(Boolean)};
  }
  async function auth(q){
    const item=[...pending].find(([,x])=>x.state===q.get('state'));
    if(!item)throw Error('OAuth state');
    const[s,x]=item;pending.delete(s);
    if(Date.now()>x.until||x.client_id!==client(s)||x.uri!==redirect(s))throw Error('OAuth expired');
    if(q.has('error'))throw Error(q.get('error_description')||'OAuth denied');
    const code=q.get('code');if(!code)throw Error('OAuth code is missing');
    const p={grant_type:'authorization_code',client_id:x.client_id,code,redirect_uri:x.uri,code_verifier:x.verify};if(x.secret)p.client_secret=x.secret;
    const t=await form(providers[s][1],p);if(!t.access_token)throw Error('Access token is missing');
    const meta=await profile(s,t,t.scope||scopes(s,ctx.cfg()));
    ctx.save(s,{...t,client:x.client_id,secret:x.secret,expires:Date.now()+Number(t.expires_in||3600)*1000,account_name:meta.name,permissions:meta.permissions});ctx.connect(s);
    return 'Готово. Вернитесь в Live Stream Control. / Return to Live Stream Control.';
  }
  async function refresh(s,t){
    const p={grant_type:'refresh_token',client_id:t.client,refresh_token:t.refresh_token};if(t.secret)p.client_secret=t.secret;
    const n=await form(providers[s][1],p),meta=await profile(s,{...t,...n},n.scope||t.permissions);
    return {...t,...n,refresh_token:n.refresh_token||t.refresh_token,expires:Date.now()+Number(n.expires_in||3600)*1000,account_name:meta.name,permissions:meta.permissions};
  }
  async function token(s){
    let t=ctx.get(s);if(!t||t.client!==client(s))throw Error('OAuth required');
    if(t.refresh_token&&Date.now()+60000>Number(t.expires||0)){const current=ctx.get(s),next=await refresh(s,t);if(current!==ctx.get(s))throw Error('OAuth cancelled');ctx.save(s,next);t=next}
    return t.access_token;
  }
  function info(){const out={};for(const s of ['tw','yt','da']){const t=ctx.get(s);out[s]=t&&t.client===client(s)?{connected:true,name:t.account_name||s,permissions:Array.isArray(t.permissions)?t.permissions:[],expires:Number(t.expires||0)}:{connected:false,name:'',permissions:[],expires:0}}return out}
  return {start,auth,token,info,cancel:s=>pending.delete(s)};
}
module.exports={oauth,json,rand};

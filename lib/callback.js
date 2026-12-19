'use strict';
const fs=require('node:fs'),http=require('node:http'),https=require('node:https');
function redirect(s,env=process.env){
  const uri={tw:env.TWITCH_REDIRECT_URI||'http://localhost:17834/oauth/twitch/callback',yt:env.YOUTUBE_REDIRECT_URI||'http://127.0.0.1:17835/',da:env.DONATIONALERTS_REDIRECT_URI||'http://127.0.0.1:17836/oauth/donationalerts/callback'}[s];
  if(!uri)throw Error('OAuth: unknown service');
  const u=new URL(uri);
  if(!['localhost','127.0.0.1'].includes(u.hostname)||!['http:','https:'].includes(u.protocol)||u.username||u.password||Number(u.port)<1024||u.search||u.hash||u.href!==uri)throw Error('OAuth: нужен точный локальный URL с портом и путём');
  return u;
}
async function listen(u,state,complete,env=process.env){
  if(!state)throw Error('OAuth state');
  const server=u.protocol==='https:'?tls():http.createServer();
  function tls(){
    if(!env.LSC_TLS_CERT||!env.LSC_TLS_KEY)throw Error('HTTPS: задайте LSC_TLS_CERT и LSC_TLS_KEY');
    return https.createServer({cert:fs.readFileSync(env.LSC_TLS_CERT),key:fs.readFileSync(env.LSC_TLS_KEY)});
  }
  let used=false,closing;
  function close(){
    used=true;
    if(!closing)closing=new Promise(resolve=>{server.close(()=>resolve());server.closeAllConnections()});
    return closing;
  }
  server.on('request',async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Type','text/plain; charset=utf-8');res.setHeader('Connection','close');
    const end=(status,text)=>{res.statusCode=status;res.end(text)};
    let r;
    try{r=new URL(req.url,u)}catch{return end(400,'Invalid URL')}
    if(req.method!=='GET'||req.headers.host!==u.host||r.origin!==u.origin||req.url.split('?')[0]!==u.pathname)return end(404,'Not found');
    const q=r.searchParams;
    if(used||q.getAll('state').length!==1||q.get('state')!==state||q.getAll('code').length+q.getAll('error').length!==1)return end(400,'Invalid callback');
    used=true;
    try{end(200,await complete(q))}catch{end(400,'Вход не завершён. Вернитесь в Live Stream Control. / Sign-in failed.')}
    finally{if(res.writableFinished||res.destroyed)void close();else res.once('close',close)}
  });
  await new Promise((ok,no)=>{
    server.once('error',no);
    server.listen(Number(u.port),'127.0.0.1',()=>{server.off('error',no);ok()});
  });
  return close;
}
function flows({auth,open,notice,changed,focus,timeout=600000}){
  const active=new Map();
  function finish(s,job){
    if(active.get(s)!==job)return;
    clearTimeout(job.timer);active.delete(s);auth.cancel(s);changed();
  }
  async function cancel(s){
    const job=active.get(s);if(!job)return;
    finish(s,job);
    try{const close=await job.ready;await close()}catch{}
  }
  async function begin(s){
    if(active.has(s))throw Error('Вход уже начат / Already signing in');
    const uri=redirect(s),url=new URL(auth.start(s));
    const job={};active.set(s,job);
    try{
      job.ready=listen(uri,url.searchParams.get('state'),async q=>{
        if(active.get(s)!==job)throw Error('Cancelled');
        try{return await auth.auth(q,s)}catch(e){if(active.get(s)===job)notice(e);throw e}
        finally{if(active.get(s)===job){finish(s,job);focus()}}
      });
      const close=await job.ready;
      if(active.get(s)!==job)return close();
      job.timer=setTimeout(()=>{void cancel(s);notice('Время входа истекло / Sign-in timed out')},timeout);
      changed();await open(url.href);
    }catch(e){if(active.get(s)===job)await cancel(s);throw e}
  }
  return {begin,cancel,pending:()=>[...active.keys()],shutdown:()=>Promise.all([...active.keys()].map(cancel))};
}
module.exports={redirect,listen,flows};

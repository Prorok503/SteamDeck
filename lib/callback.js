'use strict';
const fs=require('node:fs');
const http=require('node:http'), https=require('node:https');
function redirect(s,env=process.env){
  const uri={tw:env.TWITCH_REDIRECT_URI||'http://localhost:17834/oauth/twitch/callback',yt:env.YOUTUBE_REDIRECT_URI||'http://127.0.0.1:17835/',da:env.DONATIONALERTS_REDIRECT_URI||'http://127.0.0.1:17836/oauth/donationalerts/callback'}[s];
  if(!uri)throw Error('OAuth: unknown service');
  const u=new URL(uri);
  if(!['localhost','127.0.0.1'].includes(u.hostname)||!['http:','https:'].includes(u.protocol)||u.username||u.password||!u.port||u.search||u.hash||u.href!==uri) throw Error('OAuth: нужен точный локальный URL с портом и путём');
  return u;
}
function listen(u,complete,env=process.env){
  const server=u.protocol==='https:'?tls():http.createServer();
  function tls(){
    if(!env.LSC_TLS_CERT||!env.LSC_TLS_KEY) throw Error('HTTPS: задайте LSC_TLS_CERT и LSC_TLS_KEY');
    return https.createServer({cert:fs.readFileSync(env.LSC_TLS_CERT),key:fs.readFileSync(env.LSC_TLS_KEY)});
  }
  let closed=false;
  const close=()=>new Promise(resolve=>{if(closed)return resolve();closed=true;if(!server.listening)return resolve();server.close(()=>resolve())});
  const finish=(res,status,text)=>{res.writeHead(status);res.end(text,()=>setImmediate(close))};
  server.on('request',async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Type','text/plain; charset=utf-8');res.setHeader('Connection','close');
    try{
      const r=new URL(req.url,u);
      if(req.method!=='GET'||req.headers.host!==u.host||r.origin!==u.origin||r.pathname!==u.pathname)return finish(res,404,'Not found');
      return finish(res,200,await complete(r.searchParams));
    }catch{return finish(res,400,'Вход не завершён. Вернитесь в Live Stream Control. / Sign-in failed.');}
  });
  server.on('error',()=>{});
  server.listen(Number(u.port),'127.0.0.1');
  return close;
}
module.exports={redirect,listen};

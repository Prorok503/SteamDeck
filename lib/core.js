const { randomUUID } = require('node:crypto');
const kinds = ['chat','system','follow','subscribe','gift','reward','donation','raid','cheer','like','other'];
const sources = ['Twitch','YouTube','DonationAlerts','Demo'];
function style() { return { direction:'bottom', align:'left', font:'Segoe UI', size:19, life:0, speed:300, enter:'slide', exit:'fade', system:true, time:true, icon:true, roles:true, colors:true, bg:'#151924', opacity:84, ink:'#f3f5ff', css:'', image:'', imageSize:'cover' }; }
function defaults() { return { port:17845,lang:'ru',theme:'system',auto:true,tray:true,geometry:true,logs:false,dir:'',history:false,update:false,top:false,chat:style(),obs:{...style(),life:24,time:false,system:false,opacity:65},events:{...style(),life:12,time:false,system:false,enter:'zoom',size:23},filters:Object.fromEntries(kinds.slice(2).map(x=>[x,true])),emotes:{'7TV':false,BTTV:false,FFZ:false},subs:false,follows:false,rewards:false,manage:false,bits:false,video:'',rewardId:'',queue:[],lists:{Mix:[]},pads:[],musicOut:'',padOut:'',musicVol:70,padVol:70}; }
function settings(raw={}) {
  const cfg=defaults();
  for (const [key,def] of Object.entries(cfg)) {
    const val=raw?.[key];
    if (val==null || typeof val!==typeof def) continue;
    if (typeof def!=='object') cfg[key]=val;
    else if (Array.isArray(def)) { if(Array.isArray(val)) cfg[key]=val; }
    else if (key==='lists') cfg.lists=Object.fromEntries(Object.entries(val).filter(([,list])=>Array.isArray(list)));
    else for(const k of Object.keys(def)) if(typeof val[k]===typeof def[k]) def[k]=val[k];
  }
  const visible=v=>['Local','YouTube'].includes(v?.kind);
  cfg.queue=cfg.queue.filter(visible);
  for(const k of Object.keys(cfg.lists)) cfg.lists[k]=cfg.lists[k].filter(visible);
  return cfg;
}
const text=(v,n=100)=>String(v??'').trim().slice(0,n);
function clean(e) { if(!e||!kinds.includes(e.type)||!sources.includes(e.source)) throw Error('Invalid event type/source'); return {id:randomUUID(),at:Date.now(),source:e.source,type:e.type,name:text(e.name)||e.source,text:text(e.text,1500),roles:Array.isArray(e.roles)?e.roles.slice(0,8).map(x=>text(x,30)):[],color:/^#[0-9a-f]{6}$/i.test(e.color)?e.color:'',highlight:!!e.highlight,reward:text(e.reward)}; }
function matches(rule,e) { if(rule.trigger==='event') return e.type===rule.event; if(rule.trigger!=='message'||e.type!=='chat') return false; if(rule.filter==='highlight'&&!e.highlight)return false; if(rule.filter==='role'&&!e.roles.some(r=>r.toLowerCase()===rule.role.trim().toLowerCase()))return false; return !rule.word||e.text.toLowerCase().includes(rule.word.toLowerCase()); }
function videoId(s) { s=text(s,500); if(/^[\w-]{11}$/.test(s))return s; let u;try{u=new URL(s)}catch{return ''} if(u.protocol!=='https:')return ''; let id=u.hostname==='youtu.be'?u.pathname.slice(1):/^(www\.|m\.|music\.)?youtube\.com$/.test(u.hostname)?u.searchParams.get('v')||u.pathname.match(/^\/(?:live|shorts|embed)\/([\w-]+)/)?.[1]:''; return /^[\w-]{11}$/.test(id||'')?id:''; }
function track(s,title) { const id=videoId(s); if(id)return {kind:'YouTube',id,title:text(title,160)||'YouTube · '+id}; throw Error('YouTube: проверьте ссылку • Check URL'); }
module.exports={kinds,sources,defaults,settings,clean,matches,videoId,track};

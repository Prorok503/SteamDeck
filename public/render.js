// Рендерер чата/OBS. Музыкальный виджет обрабатывается отдельно и не получает чатовые сообщения.
const names={chat:"Чат",system:"Система",follow:"Отслеживание",subscribe:"Подписка",gift:"Подарочная подписка",reward:"Награда",donation:"Донат",raid:"Рейд",cheer:"Биты",like:"Лайк",other:"Другое"};
const label=(v,lang)=>lang==="en"?v[0].toUpperCase()+v.slice(1):names[v]||v;
function feed(root,mode){
  const shadow=root.shadowRoot||root.attachShadow({mode:"open"});
  shadow.replaceChildren();
  let settings,o,records=[],timers=new Set();
  const node=(p,t,c,s)=>{const n=document.createElement(t);n.className=c;if(s!=null)n.textContent=s;p.append(n);return n};
  const css=node(shadow,"style",""),box=node(shadow,"div","feed");
  function redraw(){
    timers.forEach(clearTimeout);timers=new Set();box.replaceChildren();
    if(mode==="music"){const t=settings.track;if(t)line({id:"m",type:"chat",source:t.kind,name:t.kind,text:t.title,roles:[],at:Date.now()});return}
    records.forEach(line);
  }
  function line(e){
    const music=mode==="music",event=mode==="events",system=e.type==="system";
    if(music&&e.id!=="m")return;
    if(!music&&(system?!o.system:event?!settings.filters[e.type]:e.type!=="chat"))return;
    const left=o.life*1000-(Date.now()-e.at);
    if(!music&&o.life&&left<=0)return;
    const row=node(box,"div","message "+e.type+(e.highlight?" highlight":""));
    row.dataset.source=e.source;
    if(o.direction==="top")box.prepend(row);
    if(o.time&&!music)node(row,"span","time",new Date(e.at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})+" ");
    if(o.icon){
      const icon=node(row,"span","icon",{Twitch:"TW",YouTube:"▶",DonationAlerts:"DA"}[e.source]||"SD");
      icon.title=e.source;
      icon.style.background={Twitch:"#8340ea",YouTube:"#de2936",DonationAlerts:"#e07519"}[e.source]||"#625ca9";
    }
    if(o.roles)for(const r of e.roles)node(row,"small","role",r+" ");
    if(event&&!system)node(row,"b","event",label(e.type,settings.lang)+" · ");
    const author=node(row,"b","author",e.name+": ");
    if(o.colors&&e.color)author.style.color=e.color;
    const body=node(row,"span","body");
    for(const s of e.text.split(/(\s+)/)){
      const src=settings.emo[s];
      if(typeof src==="string"&&src.startsWith("https://cdn.")){const img=node(body,"img","emote");img.alt=s;img.src=src}else body.append(s);
    }
    if(box.childElementCount>100)(o.direction==="top"?box.lastChild:box.firstChild).remove();
    if(!music&&o.life){
      const later=(fn,ms)=>{const id=setTimeout(()=>{timers.delete(id);fn()},ms);timers.add(id)};
      later(()=>{if(!row.isConnected)return;if(o.exit==="none")return row.remove();row.style.animation="none";void row.offsetWidth;row.style.animation=`${o.exit} ${o.speed}ms reverse both`;later(()=>row.remove(),o.speed)},left);
    }
  }
  return m=>{
    if(m.type==="item"){
      if(mode==="music")return;
      records.push(m.e);if(records.length>100)records.shift();line(m.e);return;
    }
    settings=m;o=m.styles[mode];
    const safeFont=String(o.font||"Segoe UI").replace(/["{};\\]/g,"");
    css.textContent=`.feed{height:100%;display:flex;flex-direction:column;justify-content:${o.direction==="bottom"?"flex-end":"flex-start"};overflow:hidden;gap:.32em;font:${o.size}px/1.36 "${safeFont}",sans-serif;text-align:${o.align};color:${o.ink}} .message{flex:none;padding:.46em .7em;border-radius:.6em;overflow-wrap:anywhere;white-space:pre-wrap;background:${o.bg+Math.round(o.opacity*2.55).toString(16).padStart(2,"0")};animation:${o.enter} ${o.speed}ms both}.system,.time,.role{opacity:.72}.time,.role{font-size:.77em}.event{color:#ffbd75}.highlight{border-left:3px solid #a48aff}.icon{display:inline-block;font:bold .64em/1.6 sans-serif;color:white;border-radius:4px;padding:0 .32em;margin-right:.5em;vertical-align:middle}.emote{height:1.55em;vertical-align:middle}@keyframes slide{from{transform:translateY(.7em);opacity:0}}@keyframes fade{from{opacity:0}}@keyframes zoom{from{opacity:0;transform:scale(.75)}}\n${o.css||""}`;
    if(o.image){box.style.backgroundImage=`url("${String(o.image).replace(/["\\]/g,"")}")`;box.style.backgroundSize=o.imageSize||"cover";box.style.backgroundPosition="center";box.style.backgroundRepeat="no-repeat"}else box.style.backgroundImage="none";
    redraw();
  };
}

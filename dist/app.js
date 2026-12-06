const places=[
 {town:'Kilfenora',name:'Kilfenora Cathedral',area:'County Clare',pos:[-9.215,52.99],short:'Eine mittelalterliche Kathedrale im Westen Irlands. Im selben Dorf ist die Tanzmusik der Kilfenora Céilí Band zu Hause.',geo:'Westlich von Kilfenora liegt der Atlantik. Feuchte Meeresluft und milde Temperaturen begünstigen das Graswachstum auf der Grünen Insel. Die Kathedrale steht seit etwa 1200 im Ort.',listen:'Klopfe zwei Schläge pro Takt und zähle jeweils drei kurze Töne: EINS-zwei-drei, VIER-fünf-sechs. Kannst du den großen Puls beibehalten?',source:'https://heritageireland.ie/unguided-sites/kilfenora-cathedral-and-high-crosses/'},
 {town:'Strokestown',name:'Strokestown Park House',area:'County Roscommon',pos:[-8.10,53.77],short:'1847 mussten rund 1.490 Menschen das Gut verlassen. Ihr Weg führte über Liverpool in Richtung Kanada.',geo:'Viele arme Familien lebten von Kartoffeln. Als ab 1845 die Kartoffelfäule ihre Ernten zerstörte, fehlte vielen das Geld für andere Lebensmittel. Das Herrenhaus gehörte dem Grundbesitzer, der die Auswanderung seiner Pächter nach Kanada finanzierte.',listen:'Achte auf die langen Töne. Wo entsteht eine Pause? Beschreibe, wie die langsame Melodie auf dich wirkt.',source:'https://strokestownpark.ie/great-famine-voices/'},
 {town:'Cobh',name:'Der alte Bahnhof',area:'County Cork',pos:[-8.30,51.85],short:'Im alten Bahnhof erzählt das Heritage Centre von der Auswanderung. Von diesem Hafen brach Annie Moore mit ihren Brüdern nach Amerika auf.',geo:'Cobh liegt an Irlands Südküste. Hier begann für Annie Moore 1891 die Überfahrt nach New York. Ihre Reise zeigt, dass Menschen auch Jahrzehnte nach der großen Hungersnot weiter auswanderten.',listen:'Stell dir den Augenblick der Abfahrt vor. Welche Stelle in der Melodie würdest du dazu spielen? Begründe deine Wahl mit dem, was du hörst.',source:'https://cobhheritage.com/about/'},
 {town:'Ellis Island',name:'Die Einwanderungsstation',area:'Hafen von New York',pos:[-74.04,40.70],short:'Am 1. Januar 1892 wurde Annie Moore hier als Erste registriert. Das heutige Hauptgebäude öffnete erst 1900.',geo:'Annie betrat eine hölzerne Station. Das Gebäude auf dem Foto entstand nach einem Brand. Auch Musik überquerte den Atlantik: Der irische Fiddler Michael Coleman zog 1914 nach New York und nahm dort später Tanzmusik auf.',listen:'Klopfe vier gleichmäßige Schläge zum Reel. Vergleiche seinen geraden Puls mit den Dreiergruppen des Jig in Kilfenora.',source:'https://www.nps.gov/places/000/ellis-architectural-highlights.htm'}
];
const $=id=>document.getElementById(id), modal=$('modal'), names=places.map(p=>p.town), visited=new Set();let selected=0,mode=0;
function link(url,label){return '<a target="_blank" rel="noopener" href="'+url+'">'+label+'</a>'}
function view(m){if(mode===m)return;mode=m;draw();const map=$('map');map.classList.remove('motion-map');void map.offsetWidth;map.classList.add('motion-map');}
function pick(i,fromList=false){selected=i;visited.add(i);if(fromList)mode=i===3?1:0;draw();const card=$('card');card.classList.remove('motion-station');void card.offsetWidth;card.classList.add('motion-station');if(fromList)scrollToMap();}
const stationIcons = ['cathedral', 'manor', 'train', 'harbor'];
function stationIcon(i) {
  return '<svg class="atlas-icon" aria-hidden="true" focusable="false"><use href="#ink-' + stationIcons[i] + '"/></svg>';
}
function draw(){
 const p=places[selected],a=window.media[selected];$('ie').setAttribute('aria-pressed',mode===0);$('na').setAttribute('aria-pressed',mode===1);
 $('map').dataset.region = mode ? 'atlantic' : 'ireland';const [l,b,r,t]=mode?[-84,35,3,61]:[-12.15,51.23,-4.55,55.55];
 $('pins').innerHTML=places.map((v,i)=>{if((!mode&&i===3)||(mode&&i===0))return '';const x=(v.pos[0]-l)/(r-l)*100,y=(t-v.pos[1])/(t-b)*100;const label=mode&&i!==3?'':v.town;return '<button class="pin '+(i===selected?'on':'')+'" style="left:'+x+'%;top:'+y+'%" aria-label="'+v.town+'" aria-pressed="'+(i===selected)+'" data-action="pick" data-index="'+i+'"><span class="dot">'+(i+1)+'</span>'+(label?'<span>'+label+'</span>':'')+'</button>'}).join('');
 $('legend').innerHTML=mode?'<i>┄ 1847 · über Liverpool nach Kanada</i><b>━ 1891/92 · Cobh nach New York</b>':'<span>● &nbsp; Tippe auf einen Ort.</span>';
 $('card').innerHTML='<img class="photo" src="'+a.img+'" alt="'+p.name+' in '+p.town+'"><div class="inside"><div class="kicker station-index">0'+(selected+1)+' / 04 · '+p.area.toUpperCase()+'</div><h2>'+p.town+'</h2><p>'+p.short+'</p><button class="action" data-action="detail">Station erkunden</button></div>';
 if (!$('list').children.length) $('list').innerHTML=places.map((v,i)=>'<button class="stop" aria-pressed="'+(i===selected)+'" data-action="pick-list" data-index="'+i+'"><div class="stop-image"><img src="'+window.media[i].img+'" alt="" loading="lazy" decoding="async"><span class="stop-number">0'+(i+1)+'</span></div><div class="stop-copy"><div><small>'+v.area+'</small><b>'+v.town+'</b></div><span class="stop-arrow" aria-hidden="true">↗</span></div></button>').join('');
 for (const button of $('list').querySelectorAll('[data-index]')) button.setAttribute('aria-pressed',String(Number(button.dataset.index)===selected));
 $('progress').textContent=visited.size+' von 4 besucht'; $('journeyProgress').value=visited.size;
}
let modalCloseTimer=0,modalExit=null;
function resetModalExit(){clearTimeout(modalCloseTimer);const previous=modalExit;modalExit=null;previous?.cancel();modal.classList.remove('motion-closing');}
function preferences(){const root=document.documentElement;show('<div class="kicker">DARSTELLUNG / LOKAL</div><h2>Einstellungen</h2><p>Diese Auswahl gilt nur für deinen Browser.</p><div class="atlas-settings"><label>Farbschema<select id="prefTheme"><option value="dark">Dunkel</option><option value="light">Hell</option></select></label><label>Textgröße<select id="prefText"><option value="normal">Normal</option><option value="large">Groß</option></select></label><label>Animationen<select id="prefMotion"><option value="on">Systemeinstellung</option><option value="off">Reduzieren</option></select></label><button type="button" class="action" id="prefReset">Zurücksetzen</button></div>','settings');const t=$('prefTheme'),f=$('prefText'),m=$('prefMotion');t.value=root.dataset.theme;f.value=root.dataset.textSize||'normal';m.value=root.dataset.motion||'on';function save(){applyTheme(t.value);root.dataset.textSize=f.value;root.dataset.motion=m.value;try{localStorage.setItem('klangatlas-theme',t.value);localStorage.setItem('klangatlas-text-size',f.value);localStorage.setItem('klangatlas-motion',m.value)}catch{}document.dispatchEvent(new Event('atlas-motion-change'))}for(const el of [t,f,m])el.addEventListener('change',save);$('prefReset').onclick=()=>{t.value='dark';f.value='normal';m.value='on';save()}}
function show(html,kind='detail'){resetModalExit();modal.dataset.kind=kind;$('body').innerHTML=html;if(!modal.open)modal.showModal();modal.scrollTop=0;}
function closeModal(){
  if(!modal.open||modal.classList.contains('motion-closing'))return;
  if(document.documentElement.dataset.motion==='off'||matchMedia('(prefers-reduced-motion: reduce)').matches||!modal.animate){modal.close();return;}
  const current=getComputedStyle(modal),from={opacity:current.opacity,translate:current.translate,scale:current.scale};
  modal.classList.add('motion-closing');
  const finish=()=>{if(!modal.open)return;modal.close();resetModalExit();};
  const exit=modal.animate([from,{opacity:0,translate:'0 18px',scale:.965}],{duration:360,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'});
  modalExit=exit;exit.onfinish=()=>{if(modalExit===exit)finish();};
  modalCloseTimer=setTimeout(()=>{if(modalExit===exit)finish();},430);
}
modal.addEventListener('cancel',e=>{e.preventDefault();closeModal();});
let backdropDown=false;
modal.addEventListener('pointerdown',e=>{backdropDown=e.target===modal&&(e.clientX<modal.getBoundingClientRect().left||e.clientX>modal.getBoundingClientRect().right||e.clientY<modal.getBoundingClientRect().top||e.clientY>modal.getBoundingClientRect().bottom);});
modal.addEventListener('click',e=>{if(backdropDown&&e.target===modal)closeModal();backdropDown=false;});
function detail(){visited.add(selected);draw();const p=places[selected],a=media[selected];show('<div class="kicker">'+p.town+'</div><h2>'+p.name+'</h2><img class="photo" src="'+a.img+'" alt="'+p.name+'"><p class="credit">'+link(a.photoSource,a.credit)+'</p><p>'+p.short+'</p><p>'+p.geo+'</p><h3>'+a.track+'</h3><p>'+p.listen+'</p><audio controls preload="none" src="'+a.audio+'"></audio><small>'+a.attribution+'</small><h3>Historische Musik entdecken</h3><p>'+link(a.musicSource,a.archiveTrack+' · im Archiv anhören')+'</p><p>'+link(p.source,'Zur Quelle des Ortes')+'</p>')}
modal.addEventListener('close',()=>{if(!modal.open){resetModalExit();$('body').replaceChildren();}});
function task(){show('<div class="kicker">KLASSENAUFGABE</div><h2>Annies Überfahrt</h2><p>Erkunde die Stationen. Von welchem Hafen fuhr Annie Moore ab und wo wurde sie nach der Überfahrt registriert?</p><form id="quiz"><label>Abfahrt<select required name="start"><option value="">Ort wählen</option>'+options()+'</select></label><label>Ankunft<select required name="end"><option value="">Ort wählen</option>'+options()+'</select></label><button class="action">Antwort prüfen</button><p id="result" aria-live="polite"></p></form>');$('quiz').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);$('result').textContent=f.get('start')==='Cobh'&&f.get('end')==='Ellis Island'?'Richtig! Annie reiste von Cobh nach Ellis Island. Dort wurde sie am 1. Januar 1892 registriert.':'Schau auf die durchgezogene Route von 1891/92. In welcher Richtung reiste Annie?'}}
function options(){return names.map(n=>'<option>'+n+'</option>').join('')}
function sources(){show('<h2>Quellen &amp; Bildnachweise</h2>'+places.map((p,i)=>{const a=media[i];return '<h3>'+p.town+'</h3><p>'+link(p.source,'Gebäude und Geschichte')+' · '+link(a.photoSource,a.credit)+' · '+link(a.license,'Bildlizenz')+'</p><p>'+link(a.musicSource,a.archiveTrack)+'</p>'}).join('')+'<h3>Kartografie &amp; Hintergrund</h3><p>'+link('https://www.naturalearthdata.com/','Kartengrundlage: Natural Earth (Public Domain)')+'. Die eingezeichneten Routen sind vereinfacht.</p><p>'+link('https://www.met.ie/index.php/climate/climate-of-ireland','Klima: Met Éireann')+' · '+link('https://www.itma.ie/blog/using-ai-technology-on-michael-colemans-recordings/','ITMA: Michael Coleman')+'</p>')}
function share(){show('<h2>Atlas teilen</h2><p>Scanne den QR-Code mit der Kamera deines Geräts.</p><div class="qr-frame"><img src="klasse.svg" alt="QR-Code für atlas.srjakob.com" width="264" height="264"></div><a class="qr-address" href="https://atlas.srjakob.com/">atlas.srjakob.com</a><button type="button" class="action qr-copy" data-action="copy-link">Link kopieren</button><p class="qr-message" id="qrMessage" role="status"></p>','share')}
async function copyAtlasLink(){const status=$('qrMessage');try{await navigator.clipboard.writeText('https://atlas.srjakob.com/');if(status)status.textContent='Link kopiert.';}catch{if(status)status.textContent='Der Link kann über die Adresse oben kopiert werden.';}}
document.addEventListener('click',event=>{
  const button=event.target.closest('button[data-action]');
  if(!button)return;
  const index=Number(button.dataset.index);
  switch(button.dataset.action){
    case 'pick': if(Number.isInteger(index)&&index>=0&&index<places.length)pick(index);break;
    case 'pick-list': if(Number.isInteger(index)&&index>=0&&index<places.length)pick(index,true);break;
    case 'detail':detail();break;
    case 'task':task();break;
    case 'preferences':preferences();break;
    case 'share':share();break;
    case 'copy-link':copyAtlasLink();break;
    case 'sources':sources();break;
    case 'close':closeModal();break;
    case 'ireland':view(0);break;
    case 'atlantic':view(1);break;
  }
});
draw();

const themeButtons = document.querySelectorAll('[data-mode]');
function applyTheme(mode) {
  document.documentElement.dataset.theme = mode;
  for (const button of themeButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  }
}
for (const button of themeButtons) {
  button.addEventListener('click', () => {
    applyTheme(button.dataset.mode);
    try { localStorage.setItem('klangatlas-theme', button.dataset.mode); } catch {}
  });
}
applyTheme(document.documentElement.dataset.theme);

let frame = 0;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
function cancelScroll() {
  cancelAnimationFrame(frame);
  frame = 0;
}
function scrollToMap() {
  cancelScroll();
  const map = $('karte');
  const start = window.scrollY;
  const maxY = document.documentElement.scrollHeight - window.innerHeight;
  const header = document.querySelector('header');
  const offset = header ? header.getBoundingClientRect().height + 18 : 12;
  const target = Math.max(0, Math.min(maxY, start + map.getBoundingClientRect().top - offset));
  const distance = target - start;
  map.focus({preventScroll:true});
  if ((reduceMotion.matches||document.documentElement.dataset.motion==='off') || Math.abs(distance) < 3) {
    window.scrollTo({top:target,left:0,behavior:'instant'});
    return;
  }
  const duration = Math.min(780, 400 + Math.abs(distance) * 0.3);
  const began = performance.now();
  function step(now) {
    const t = Math.min(1, (now - began) / duration);
    const eased = t * t * (3 - 2 * t);
    window.scrollTo({top:start + distance * eased,left:0,behavior:'instant'});
    frame = t < 1 ? requestAnimationFrame(step) : 0;
  }
  frame = requestAnimationFrame(step);
}
for (const event of ['touchstart','wheel','pointerdown','keydown']) {
  window.addEventListener(event, cancelScroll, {passive:true});
}
for (const anchor of document.querySelectorAll('a[href="#karte"]')) {
  anchor.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== '#karte') history.pushState(null, '', '#karte');
    scrollToMap();
  });
}

/* Reveal content as it enters the viewport. No animation for reduced motion. */
if (!(reduceMotion.matches||document.documentElement.dataset.motion==='off') && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries=>{
    for(const entry of entries) if(entry.isIntersecting){
      entry.target.classList.remove('is-awaiting');
      observer.unobserve(entry.target);
    }
  },{threshold:0,rootMargin:'0px 0px -24px 0px'});
  const elements=document.querySelectorAll('.motion-stage,.sectiontitle,#list .stop,.xv-footer-head,.xv-wordmark');
  elements.forEach((element,index)=>{
    const bounds=element.getBoundingClientRect();
    if(bounds.top>innerHeight-24){
      element.classList.add('scroll-reveal','is-awaiting');
      if(element.matches('.stop')) element.style.setProperty('--reveal-delay',Math.min(Number(element.dataset.index)*65,195)+'ms');
      observer.observe(element);
    }
  });
  document.addEventListener('focusin',event=>{const el=event.target.closest('.is-awaiting');if(el){el.classList.remove('is-awaiting');observer.unobserve(el);}});
}

/* Unified site motion. Enhancements do not intercept navigation or authentication. */
(()=>{
  const root=document.documentElement, reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const background=document.createElement('div');background.className='motion-ambient';background.setAttribute('aria-hidden','true');document.body.prepend(background);
  let frame=0;
  function paint(){frame=0;const max=Math.max(1,root.scrollHeight-innerHeight),p=Math.max(0,Math.min(1,scrollY/max));background.style.setProperty('--motion-y',(reduced.matches||document.documentElement.dataset.motion==='off')?'0px':(p*180-45)+'px');background.style.setProperty('--motion-x',(reduced.matches||document.documentElement.dataset.motion==='off')?'0px':(p*115)+'px');background.style.setProperty('--motion-back',(reduced.matches||document.documentElement.dataset.motion==='off')?'0px':(-p*150)+'px');background.style.setProperty('--motion-angle',(reduced.matches||document.documentElement.dataset.motion==='off')?'0deg':(p*20)+'deg');}
  function queue(){if(!frame)frame=requestAnimationFrame(paint)}
  addEventListener('scroll',queue,{passive:true});addEventListener('resize',queue,{passive:true});paint();
  const legal=document.body.classList.contains('motion-legal');
  if(legal)for(const link of document.querySelectorAll('main nav.tabs a'))if(link.getAttribute('href')===location.pathname)link.setAttribute('aria-current','page');
  const selectors=legal?'main > h1,main > h2,main > p,main > ul,main > ol,.xv-footer-head,.xv-wordmark':'.xv-footer-head,.xv-wordmark';
  const targets=[...document.querySelectorAll(selectors)].filter(el=>!el.closest('[hidden]'));
  let observer=null;
  function reveal(el){el.classList.remove('motion-wait');observer?.unobserve(el);}
  if(!(reduced.matches||document.documentElement.dataset.motion==='off')&&'IntersectionObserver' in window){
    observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting)reveal(entry.target);},{threshold:0,rootMargin:'0px 0px -12px 0px'});
    for(const el of targets){el.classList.add('motion-reveal');if(el.getBoundingClientRect().top>innerHeight-12){el.classList.add('motion-wait');observer.observe(el);}}
    document.addEventListener('focusin',e=>{const el=e.target.closest('.motion-wait');if(el)reveal(el);});
  }
  const disclosureStates=[];
  for(const detail of document.querySelectorAll('details.qr-disclosure,details.analytics-values')){
    const summary=detail.querySelector(':scope > summary');if(!summary)continue;
    const body=document.createElement('div');body.className='motion-disclosure-body';
    for(const node of [...detail.childNodes])if(node!==summary)body.append(node);
    detail.append(body);
    const state={detail,body,target:detail.open,animation:null};disclosureStates.push(state);
    function settle(open){const previous=state.animation;state.animation=null;previous?.cancel();state.target=open;detail.open=open;body.style.removeProperty('height');body.style.removeProperty('overflow');body.style.removeProperty('opacity');summary.removeAttribute('aria-expanded');}
    state.settle=settle;
    summary.addEventListener('click',event=>{
      if((reduced.matches||document.documentElement.dataset.motion==='off')||typeof body.animate!=='function')return;
      event.preventDefault();
      const open=!state.target,start=detail.open?body.getBoundingClientRect().height:0;
      const opacity=detail.open?Number(getComputedStyle(body).opacity):0;
      const previous=state.animation;state.animation=null;previous?.cancel();state.target=open;
      if(!open&&body.contains(document.activeElement))summary.focus({preventScroll:true});
      if(open)detail.open=true;
      body.style.height='auto';const end=open?body.getBoundingClientRect().height:0;
      body.style.height=start+'px';body.style.overflow='hidden';body.style.opacity=String(opacity);summary.setAttribute('aria-expanded',String(open));
      // Keep native details open through the entire exit; animate both dimensions explicitly.
      const animation=body.animate([{height:start+'px',opacity},{height:end+'px',opacity:open?1:0}],{duration:open?420:380,easing:open?'cubic-bezier(.16,1,.3,1)':'cubic-bezier(.4,0,.2,1)',fill:'forwards'});
      state.animation=animation;animation.onfinish=()=>{if(state.animation===animation)settle(open);};
      animation.oncancel=()=>{if(state.animation===animation)settle(state.target);};
    });
    detail.addEventListener('toggle',()=>{if(!state.animation)state.target=detail.open;});
  }
  function resetMotion(){if((reduced.matches||document.documentElement.dataset.motion==='off')){observer?.disconnect();for(const el of targets)reveal(el);for(const state of disclosureStates)state.settle(state.target);}queue();}
  document.addEventListener('atlas-motion-change',resetMotion);
  if(typeof reduced.addEventListener==='function')reduced.addEventListener('change',resetMotion);else reduced.addListener?.(resetMotion);
  document.addEventListener('click',event=>{
    if((reduced.matches||document.documentElement.dataset.motion==='off'))return;
    const control=event.target.closest('button:not(.pin):not(.login-map-pin):not(.pixel-city),summary');
    if(!control||control.disabled||control.closest('details')&&control.matches('summary'))return;
    if(control.animate)control.animate([{scale:1},{scale:.975,offset:.35},{scale:1}],{duration:220,easing:'ease-out'});
  },{passive:true});
})();

/* Xenuvu developer signature — self-contained, no network requests. */
function initDeveloperSignature(){
 const canvases=[...document.querySelectorAll('.xv-pixel-sphere')];
 if(!canvases.length)return;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)'),states=[];
 const count=920, golden=Math.PI*(3-Math.sqrt(5));
 const points=Array.from({length:count},(_,i)=>{const y=1-2*(i+.5)/count,r=Math.sqrt(1-y*y),a=i*golden;return [Math.cos(a)*r,y,Math.sin(a)*r,i];});
 for(const canvas of canvases){
  const ctx=canvas.getContext('2d');if(!ctx)continue;
  const state={canvas,ctx,visible:true};states.push(state);canvas.parentElement.classList.add('sphere-ready');
 }
 if(!states.length)return;
 let frame=0,last=0;
 function draw(state,t){
  const {canvas,ctx}=state,w=canvas.width,h=canvas.height,r=w*.445,cx=w/2,cy=h/2;
  ctx.clearRect(0,0,w,h);
  const a=t*.00037,ca=Math.cos(a),sa=Math.sin(a),tilt=.32,ct=Math.cos(tilt),st=Math.sin(tilt);
  for(const [x,y,z,i] of points){
   const rx=x*ca+z*sa,rz=z*ca-x*sa,ry=y*ct-rz*st,depth=y*st+rz*ct;
   if(depth<-.02)continue;
   const light=Math.max(0,Math.min(1,.48+(-rx*.28-ry*.37+depth*.5)));
   const wave=.5+.5*Math.sin(i*1.73+t*.002+ry*8);
   const brightness=.17+light*.64+wave*.15;
   const size=.85+light*.9+wave*.45;
   ctx.fillStyle='rgba(244,244,240,'+Math.min(1,brightness).toFixed(3)+')';
   ctx.fillRect(Math.round(cx+rx*r-size/2),Math.round(cy+ry*r-size/2),size,size);
  }
  // Narrow travelling highlight, still formed only from the sphere's points.
 }
 function tick(t){frame=0;if((reduced.matches||document.documentElement.dataset.motion==='off')||document.hidden)return;
  if(t-last>32){last=t;for(const state of states)if(state.visible)draw(state,t);}
  if(states.some(s=>s.visible))frame=requestAnimationFrame(tick);
 }
 function resume(){if(frame)cancelAnimationFrame(frame);frame=0;if((reduced.matches||document.documentElement.dataset.motion==='off')){for(const state of states)draw(state,1600);return;}if(!document.hidden&&states.some(s=>s.visible))frame=requestAnimationFrame(tick);}
 for(const state of states)draw(state,1600);
 if('IntersectionObserver' in window){const observer=new IntersectionObserver(entries=>{for(const entry of entries){const state=states.find(s=>s.canvas===entry.target);if(state)state.visible=entry.isIntersecting;}resume();});for(const state of states)observer.observe(state.canvas);}
 document.addEventListener('visibilitychange',resume);document.addEventListener('atlas-motion-change',resume);
 if(reduced.addEventListener)reduced.addEventListener('change',resume);else reduced.addListener?.(resume);
 resume();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initDeveloperSignature,{once:true});else initDeveloperSignature();

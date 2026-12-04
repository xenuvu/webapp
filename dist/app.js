const places=[
 {town:'Kilfenora',name:'Kilfenora Cathedral',area:'County Clare',pos:[-9.215,52.99],short:'Eine mittelalterliche Kathedrale im Westen Irlands. Im selben Dorf ist die Tanzmusik der Kilfenora Céilí Band zu Hause.',geo:'Westlich von Kilfenora liegt der Atlantik. Feuchte Meeresluft und milde Temperaturen begünstigen das Graswachstum auf der Grünen Insel. Die Kathedrale steht seit etwa 1200 im Ort.',listen:'Klopfe zwei Schläge pro Takt und zähle jeweils drei kurze Töne: EINS-zwei-drei, VIER-fünf-sechs. Kannst du den großen Puls beibehalten?',source:'https://heritageireland.ie/unguided-sites/kilfenora-cathedral-and-high-crosses/'},
 {town:'Strokestown',name:'Strokestown Park House',area:'County Roscommon',pos:[-8.10,53.77],short:'1847 mussten rund 1.490 Menschen das Gut verlassen. Ihr Weg führte über Liverpool in Richtung Kanada.',geo:'Viele arme Familien lebten von Kartoffeln. Als ab 1845 die Kartoffelfäule ihre Ernten zerstörte, fehlte vielen das Geld für andere Lebensmittel. Das Herrenhaus gehörte dem Grundbesitzer, der die Auswanderung seiner Pächter nach Kanada finanzierte.',listen:'Achte auf die langen Töne. Wo entsteht eine Pause? Beschreibe, wie die langsame Melodie auf dich wirkt.',source:'https://strokestownpark.ie/great-famine-voices/'},
 {town:'Cobh',name:'Der alte Bahnhof',area:'County Cork',pos:[-8.30,51.85],short:'Im alten Bahnhof erzählt das Heritage Centre von der Auswanderung. Von diesem Hafen brach Annie Moore mit ihren Brüdern nach Amerika auf.',geo:'Cobh liegt an Irlands Südküste. Hier begann für Annie Moore 1891 die Überfahrt nach New York. Ihre Reise zeigt, dass Menschen auch Jahrzehnte nach der großen Hungersnot weiter auswanderten.',listen:'Stell dir den Augenblick der Abfahrt vor. Welche Stelle in der Melodie würdest du dazu spielen? Begründe deine Wahl mit dem, was du hörst.',source:'https://cobhheritage.com/about/'},
 {town:'Ellis Island',name:'Die Einwanderungsstation',area:'Hafen von New York',pos:[-74.04,40.70],short:'Am 1. Januar 1892 wurde Annie Moore hier als Erste registriert. Das heutige Hauptgebäude öffnete erst 1900.',geo:'Annie betrat eine hölzerne Station. Das Gebäude auf dem Foto entstand nach einem Brand. Auch Musik überquerte den Atlantik: Der irische Fiddler Michael Coleman zog 1914 nach New York und nahm dort später Tanzmusik auf.',listen:'Klopfe vier gleichmäßige Schläge zum Reel. Vergleiche seinen geraden Puls mit den Dreiergruppen des Jig in Kilfenora.',source:'https://www.nps.gov/places/000/ellis-architectural-highlights.htm'}
];
const $=id=>document.getElementById(id), modal=$('modal'), names=places.map(p=>p.town), visited=new Set();let selected=0,mode=0;
function link(url,label){return '<a target="_blank" rel="noopener" href="'+url+'">'+label+'</a>'}
function view(m){mode=m;draw()}
function pick(i,fromList=false){selected=i;visited.add(i);if(fromList)mode=i===3?1:0;draw();if(fromList)scrollToMap()}
const stationIcons = ['cathedral', 'manor', 'train', 'harbor'];
function stationIcon(i) {
  return '<svg class="atlas-icon" aria-hidden="true" focusable="false"><use href="#ink-' + stationIcons[i] + '"/></svg>';
}
function draw(){
 const p=places[selected],a=window.media[selected];$('ie').setAttribute('aria-pressed',mode===0);$('na').setAttribute('aria-pressed',mode===1);
 $('map').dataset.region = mode ? 'atlantic' : 'ireland';const [l,b,r,t]=mode?[-84,35,3,61]:[-12.15,51.23,-4.55,55.55];
 $('pins').innerHTML=places.map((v,i)=>{if((!mode&&i===3)||(mode&&i===0))return '';const x=(v.pos[0]-l)/(r-l)*100,y=(t-v.pos[1])/(t-b)*100;const label=mode&&i!==3?'':v.town;return '<button class="pin '+(i===selected?'on':'')+'" style="left:'+x+'%;top:'+y+'%" aria-label="'+v.town+'" data-action="pick" data-index="'+i+'"><span class="dot">'+(i+1)+'</span>'+(label?'<span>'+label+'</span>':'')+'</button>'}).join('');
 $('legend').innerHTML=mode?'<i>┄ 1847 · über Liverpool nach Kanada</i><b>━ 1891/92 · Cobh nach New York</b>':'<span>● &nbsp; Tippe auf einen Ort.</span>';
 $('card').innerHTML='<img class="photo" src="'+a.img+'" alt="'+p.name+' in '+p.town+'"><div class="inside"><div class="kicker">'+p.area.toUpperCase()+'</div><h2>'+p.town+'</h2><p>'+p.short+'</p><button class="action" data-action="detail">Station erkunden</button></div>';
 if (!$('list').children.length) $('list').innerHTML=places.map((v,i)=>'<button class="stop" aria-pressed="'+(i===selected)+'" data-action="pick-list" data-index="'+i+'"><div class="stop-image"><img src="'+window.media[i].img+'" alt="" loading="lazy" decoding="async"><span class="stop-number">0'+(i+1)+'</span></div><div class="stop-copy"><div><small>'+v.area+'</small><b>'+v.town+'</b></div><span class="stop-arrow" aria-hidden="true">↗</span></div></button>').join('');
 for (const button of $('list').querySelectorAll('[data-index]')) button.setAttribute('aria-pressed',String(Number(button.dataset.index)===selected));
 $('progress').textContent=visited.size+' von 4 besucht';
}
function show(html,kind='detail'){modal.dataset.kind=kind;$('body').innerHTML=html;if(!modal.open)modal.showModal();modal.scrollTop=0}
function detail(){visited.add(selected);draw();const p=places[selected],a=media[selected];show('<div class="kicker">'+p.town+'</div><h2>'+p.name+'</h2><img class="photo" src="'+a.img+'" alt="'+p.name+'"><p class="credit">'+link(a.photoSource,a.credit)+'</p><p>'+p.short+'</p><p>'+p.geo+'</p><h3>'+a.track+'</h3><p>'+p.listen+'</p><audio controls preload="none" src="'+a.audio+'"></audio><small>'+a.attribution+'</small><h3>Historische Musik entdecken</h3><p>'+link(a.musicSource,a.archiveTrack+' · im Archiv anhören')+'</p><p>'+link(p.source,'Zur Quelle des Ortes')+'</p>')}
modal.addEventListener('close',()=>{if(!modal.open)$('body').replaceChildren()});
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
    case 'share':share();break;
    case 'copy-link':copyAtlasLink();break;
    case 'sources':sources();break;
    case 'close':modal.close();break;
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
  if (reduceMotion.matches || Math.abs(distance) < 3) {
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
if (!reduceMotion.matches && 'IntersectionObserver' in window) {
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

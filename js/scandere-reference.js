(()=>{
const root=document.getElementById('scandere-spatial-graph-v2');
const $=s=>root.querySelector(s), canvas=$('canvas'),ctx=canvas.getContext('2d');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const colors={core:'#d6ffe9',trade:'#a0f4d3',team:'#9cbffb',money:'#ffbe87'};
let disposed=false,loadingTimer=0,lastLinksKey='',lastLabelsKey='';
const linksCache=new Map();
const rendererLabel=$('.scg-space-label span:last-child');
function setRenderState(state){root.dataset.renderState=state;$('[data-action="sale"]').disabled=busy||!['webgl','canvas'].includes(state);if(rendererLabel)rendererLabel.textContent=state==='webgl'?'3D / DEMO':state==='canvas'?'2D / DEMO':'ЗАГРУЗКА';}
function loadFailed(){if(disposed)return;clearTimeout(loadingTimer);setRenderState('error');$('[data-load-title]').textContent='Объёмная модель пока недоступна';$('[data-load-text]').textContent='Не удалось загрузить 3D-движок или включить WebGL. Можно повторить загрузку или открыть облегчённую схему.';$('.scg-load-actions').hidden=false;}
$('[data-load-retry]').onclick=()=>location.reload();
$('[data-load-fallback]').onclick=()=>{clearTimeout(loadingTimer);setRenderState('canvas');$('[data-caption]').textContent='Облегчённая схема · 3D-модель недоступна';wake();};
const nodes=[
{id:'core',name:'Scandere',group:'core',type:'core',p:[0,0,0],r:28,desc:'Точки, запасы, команда и деньги связаны в одной модели компании'},
{id:'trade',name:'Продажи',group:'trade',type:'module',p:[-145,30,10],r:19,desc:'Каждая продажа связана с местом, товаром, сотрудником и оплатой'},
{id:'team',name:'Команда',group:'team',type:'module',p:[100,-100,-55],r:18,desc:'Люди, роли и ответственность за операции'},
{id:'money',name:'Деньги',group:'money',type:'module',p:[115,90,20],r:19,desc:'Движение денег связано с операциями и объясняет состояние кассы'},
{id:'point1',name:'Заречная',group:'trade',type:'point',p:[-220,-65,65],r:13,desc:'Торговая точка связана со складом, командой и кассой',sales:0},
{id:'point2',name:'Северная',group:'trade',type:'point',p:[-218,100,-65],r:12,desc:'Вторая точка той же компании. Продажи учитываются отдельно',sales:0},
{id:'stock',name:'Склад',group:'trade',type:'warehouse',p:[-60,130,100],r:16,desc:'Источник запасов для торговых точек. Демопродажа списывает одну единицу',stock:20},
{id:'staff',name:'Сотрудники',group:'team',type:'staff',p:[175,-145,60],r:13,desc:'Участник продажи и ответственная команда получают связанное событие'},
{id:'chat',name:'Чат',group:'team',type:'chat',p:[30,-170,90],r:11,desc:'Подтверждённая продажа появляется в сообщении рабочего чата',messages:0},
{id:'cash',name:'Касса',group:'money',type:'cash',p:[220,25,105],r:14,desc:'В этой демонстрации оплата наличными увеличивает кассу',cash:0},
{id:'report',name:'Отчёт',group:'money',type:'report',p:[65,160,-80],r:14,desc:'Выручка и валовой результат связаны с исходной продажей',revenue:0,profit:0},
{id:'dept',name:'Отдел',group:'team',type:'department',p:[160,-60,-155],r:12,desc:'Концепция workspace: отдел отвечает за задачи и взаимодействует с командой'}
];
const edges=[];
function edge(a,b,label){if(!edges.some(e=>(e.a===a&&e.b===b)||(e.b===a&&e.a===b)))edges.push({a,b,label});}
edge('core','trade','Область продаж');edge('core','team','Участники компании');edge('core','money','Финансовый контур');
edge('trade','point1','Продажи точки');edge('trade','point2','Продажи точки');edge('trade','stock','Товарный учёт');
edge('team','staff','Участники');edge('team','chat','Обсуждения');edge('team','dept','Оргструктура · концепция');
edge('money','cash','Наличные');edge('money','report','Финансовый результат');
for(const id of ['point1','point2']){edge(id,'stock','Получает и списывает товар');edge(id,'staff','Кто оформляет продажу');edge(id,'cash','Куда поступает оплата');}
edge('cash','report','Подтверждённая оплата');edge('staff','chat','Событие продажи');edge('stock','report','Себестоимость');
let selected='core',activePoint='point1',yaw=-.22,pitch=.2,zoom=1,width=600,height=482,dpr=1,drag=null,moved=false,hover=null,visible=true,raf=0,last=0,busy=false,added=0,sequence=null,glows={},projected=[];
let motionUntil=0,linkSignalStart=-Infinity;
// A short, staggered flow on selection; idle scenes do not keep rendering.
function linkSignal(e,now){
 if(reduce.matches||sequence)return null;
 const age=now-linkSignalStart;
 if(age<0||age>2800)return null;
 const connected=e.a===selected||e.b===selected;
 if(!connected)return null;
 const index=edges.indexOf(e),elapsed=age-(index%4)*110;
 if(elapsed<0||elapsed>2100)return null;
 const t=elapsed/2100;
 return {t:e.a===selected?t:1-t,opacity:Math.sin(Math.PI*t)};
}
const byId=id=>nodes.find(n=>n.id===id);
const moneyFormatter=new Intl.NumberFormat('ru-RU');
const money=n=>moneyFormatter.format(n)+' ₽';
function neighbors(id){return edges.filter(e=>e.a===id||e.b===id).map(e=>({node:byId(e.a===id?e.b:e.a),label:e.label}));}
function fillSelect(){const s=$('#scg-select');s.replaceChildren();for(const n of nodes){const o=document.createElement('option');o.value=n.id;o.textContent=n.name;s.append(o);}s.value=selected;$('[data-count]').textContent=nodes.length+' объектов';}
function panel(){const n=byId(selected);$('[data-title]').textContent=n.name;$('[data-description]').textContent=n.desc;
$('[data-kind]').textContent={core:'Общее пространство',module:'Область процессов',point:'Торговая точка',warehouse:'Товарные запасы',staff:'Люди и роли',department:'Workspace · концепция',cash:'Денежный учёт',report:'Результат бизнеса',chat:'Коммуникации'}[n.type];
let label='Прямых связей',v=neighbors(n.id).length;
if(n.type==='point'){label='Демопродаж';v=n.sales||0;}if(n.type==='warehouse'){label='Остаток товара';v=n.stock+' шт.';}if(n.type==='cash'){label='В кассе';v=money(n.cash);}if(n.type==='report'){label='Выручка';v=money(n.revenue);}if(n.type==='chat'){label='Новых сообщений';v=n.messages;}
$('[data-stat] span').textContent=label;$('[data-stat] strong').textContent=v;
const linksKey=n.id+'|'+edges.length;if(lastLinksKey!==linksKey){lastLinksKey=linksKey;const links=$('[data-links]');if(!linksCache.has(linksKey)){const buttons=neighbors(n.id).map(item=>{const b=document.createElement('button');b.type='button';b.className='scg-link';b.textContent=item.node.name+' ↗';const small=document.createElement('small');small.textContent=item.label;b.append(small);b.onclick=()=>select(item.node.id);return b;});linksCache.set(linksKey,buttons);}links.replaceChildren(...linksCache.get(linksKey));}
$('#scg-select').value=selected;$('[data-context]').textContent=byId(activePoint).name+' → Склад → Касса → Команда → Отчёт';}
function select(id){if(!byId(id)||id===selected)return;selected=id;if(byId(id).type==='point')activePoint=id;panel();if(engine)engine.startTransition();wake(reduce.matches?0:1100);}
function project(p){const ca=Math.cos(yaw),sa=Math.sin(yaw),cb=Math.cos(pitch),sb=Math.sin(pitch);let x=p[0]*ca+p[2]*sa,z=-p[0]*sa+p[2]*ca,y=p[1]*cb-z*sb;z=p[1]*sb+z*cb;const f=650/(650+z);const scale=Math.min(width/650,height/500)*zoom;return{x:width*.49+x*scale*f,y:height*.49+y*scale*f,z,s:scale*f};}
function pathFor(a,b){const x=(a.x+b.x)/2,y=(a.y+b.y)/2;const dx=b.x-a.x,dy=b.y-a.y;return {x1:a.x,y1:a.y,cx:x-dy*.065,cy:y+dx*.065,x2:b.x,y2:b.y};}
function strokePath(p){ctx.moveTo(p.x1,p.y1);ctx.quadraticCurveTo(p.cx,p.cy,p.x2,p.y2);}
function particle(p,t){return{x:(1-t)*(1-t)*p.x1+2*(1-t)*t*p.cx+t*t*p.x2,y:(1-t)*(1-t)*p.y1+2*(1-t)*t*p.cy+t*t*p.y2};}
function advanceSequence(now){
 if(!sequence)return null;
 const elapsed=now-sequence.start,index=Math.floor(elapsed/700);
 for(let k=sequence.index+1;k<=Math.min(index,sequence.steps.length-1);k++){const step=sequence.steps[k];step.apply();glows[step.b]=now+900;$('[data-caption]').textContent=step.text;sequence.index=k;panel();}
 if(index<sequence.steps.length)return {...sequence.steps[index],t:(elapsed%700)/700};
 sequence=null;busy=false;$('[data-action="sale"]').disabled=false;$('[data-result]').textContent='Продажа проведена: −1 товар · +1 500 ₽ в кассе · +600 ₽ валовой прибыли · сообщение в чат. Выручка демо: '+money(byId('report').revenue);$('[data-caption]').textContent='Операция связала 5 областей';panel();return null;
}
function draw(now){
ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
const bg=ctx.createRadialGradient(width*.48,height*.47,0,width*.48,height*.47,width*.5);bg.addColorStop(0,'#18302d44');bg.addColorStop(1,'#07101400');ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);
// A receding ground grid anchors depth without adding decorative nodes.
ctx.strokeStyle='#42575c22';ctx.lineWidth=.6;
for(let i=-4;i<=4;i++){let a=project([i*80,210,-340]),b=project([i*80,210,340]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();a=project([-340,210,i*80]);b=project([340,210,i*80]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
projected=nodes.map(n=>({...n,...project(n.p)}));const lookup=Object.fromEntries(projected.map(n=>[n.id,n]));
for(const e of edges){const a=lookup[e.a],b=lookup[e.b],related=selected==='core'||e.a===selected||e.b===selected;const isMain=e.a==='core';ctx.beginPath();strokePath(pathFor(a,b));ctx.strokeStyle=related?(isMain?'#8bbaac75':'#729ba77a'):'#42607029';ctx.lineWidth=isMain?1.2:.7;ctx.stroke();}
const pulse=advanceSequence(now);
if(pulse){const a=lookup[pulse.a],b=lookup[pulse.b],p=pathFor(a,b);ctx.beginPath();strokePath(p);ctx.strokeStyle='#b6ffdf';ctx.shadowBlur=12;ctx.shadowColor='#8df0cd';ctx.lineWidth=1.8;ctx.stroke();const q=particle(p,pulse.t);ctx.fillStyle='#f0fff5';ctx.beginPath();ctx.arc(q.x,q.y,4,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;}
const ordered=[...projected].sort((a,b)=>b.z-a.z);
for(const n of ordered){const linked=selected==='core'||n.id===selected||neighbors(selected).some(v=>v.node.id===n.id);const isSelected=n.id===selected;const glow=(glows[n.id]||0)>now;const color=colors[n.group];const r=Math.max(6,n.r*n.s);ctx.globalAlpha=linked?1:.32;
const halo=ctx.createRadialGradient(n.x,n.y,r*.3,n.x,n.y,r*3.5);halo.addColorStop(0,color+(isSelected||glow?'55':'20'));halo.addColorStop(1,color+'00');ctx.fillStyle=halo;ctx.beginPath();ctx.arc(n.x,n.y,r*3.5,0,Math.PI*2);ctx.fill();
// Metallic sphere: directional highlight and a thin equatorial ring.
const sphere=ctx.createRadialGradient(n.x-r*.35,n.y-r*.4,0,n.x+r*.28,n.y+r*.3,r*1.35);sphere.addColorStop(0,'#effff5');sphere.addColorStop(.16,color);sphere.addColorStop(.48,color+'a0');sphere.addColorStop(1,'#071418');ctx.fillStyle=sphere;ctx.beginPath();ctx.arc(n.x,n.y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle=color+'90';ctx.lineWidth=.65;ctx.stroke();
ctx.save();ctx.translate(n.x,n.y);ctx.rotate(-.5+pitch*.3);ctx.scale(1,.32);ctx.beginPath();ctx.arc(0,0,r*1.5,0,Math.PI*2);ctx.strokeStyle=color+(isSelected?'d0':'60');ctx.lineWidth=1;ctx.stroke();ctx.restore();
if(isSelected){ctx.beginPath();ctx.arc(n.x,n.y,r+7,0,Math.PI*2);ctx.strokeStyle='#e6fff4aa';ctx.setLineDash([2,4]);ctx.lineWidth=.8;ctx.stroke();ctx.setLineDash([]);}if(n.id==='core'){ctx.fillStyle='#10251d';ctx.font='500 '+Math.max(14,r*.78)+'px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('S',n.x,n.y);}
n.hit=r+12;
}
ctx.globalAlpha=1;
// Label collision handling: selected and directly related labels take priority.
const boxes=[];const priority=[...projected].sort((a,b)=>((b.id===selected?10:0)+(b.type==='module'?3:0))-((a.id===selected?10:0)+(a.type==='module'?3:0)));
for(const n of priority){const related=selected==='core'||n.id===selected||neighbors(selected).some(v=>v.node.id===n.id);if(!related&&n.id!==hover)continue;ctx.font=(n.id===selected?'500 ':'400 ')+(n.type==='core'?14:12)+'px Arial';const tw=ctx.measureText(n.name).width;const r=n.r*n.s;let choices=[[n.x+r+11,n.y-4],[n.x-tw-r-11,n.y-4],[n.x-tw/2,n.y+r+20],[n.x-tw/2,n.y-r-20]];let placed=null;
for(const [x,y]of choices){const box={x,y:y-10,w:tw+4,h:17};if(x<8||x+tw>width-8||y<52||y>height-60)continue;if(boxes.some(b=>box.x<b.x+b.w+6&&box.x+box.w+6>b.x&&box.y<b.y+b.h+5&&box.y+box.h+5>b.y))continue;placed={x,y,box};break;}
if(placed){boxes.push(placed.box);ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.strokeStyle='#070e12';ctx.lineWidth=4;ctx.strokeText(n.name,placed.x,placed.y);ctx.fillStyle=n.id===selected?'#f0fff6':'#bfcccf';ctx.fillText(n.name,placed.x,placed.y);}}
}
function animate(now){raf=0;if(!visible||document.hidden||disposed)return;draw(now);if((sequence||now<motionUntil)&&!raf)raf=requestAnimationFrame(animate);}
function wake(ms=0){motionUntil=Math.max(motionUntil,performance.now()+ms);if(!raf&&visible&&!document.hidden&&!disposed)raf=requestAnimationFrame(animate);}
// CSS Grid sizes the scene from the panel's natural height. ResizeObserver only
// schedules backing-buffer updates, never synchronous layout writes.
let resizeFrame=0;
function resize(){
 if(!root.isConnected)return;
 const r=canvas.getBoundingClientRect();
 if(r.width<=0||r.height<=0)return;
 width=r.width;height=r.height;dpr=Math.min(devicePixelRatio||1,2);
 const bufferWidth=Math.max(1,Math.round(width*dpr));
 const bufferHeight=Math.max(1,Math.round(height*dpr));
 if(canvas.width!==bufferWidth)canvas.width=bufferWidth;
 if(canvas.height!==bufferHeight)canvas.height=bufferHeight;
 wake();
}
function scheduleResize(){
 if(resizeFrame||!root.isConnected)return;
 resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;resize();});
}
const observer=new ResizeObserver(scheduleResize);
observer.observe($('.scg-space'));
const io=new IntersectionObserver(([e])=>{visible=e.isIntersecting;if(visible)wake();else if(raf){cancelAnimationFrame(raf);raf=0;}});io.observe(canvas);
function hit(x,y){return [...projected].sort((a,b)=>a.z-b.z).find(n=>Math.hypot(n.x-x,n.y-y)<Math.max(n.hit||18,20));}
canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY};moved=false;});
canvas.addEventListener('pointermove',e=>{if(drag){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)>4)moved=true;yaw-=dx*.006;pitch=Math.max(-1.2,Math.min(1.2,pitch+dy*.006));drag.x=e.clientX;drag.y=e.clientY;wake();}else{const r=canvas.getBoundingClientRect(),n=hit(e.clientX-r.left,e.clientY-r.top);const id=n?n.id:null;if(id!==hover){hover=id;canvas.style.cursor=n?'pointer':'grab';wake();}}});
canvas.addEventListener('pointerup',e=>{if(!moved){const r=canvas.getBoundingClientRect(),n=hit(e.clientX-r.left,e.clientY-r.top);if(n)select(n.id);}drag=null;});canvas.addEventListener('pointercancel',()=>drag=null);
canvas.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();zoom=Math.max(.6,Math.min(1.7,zoom-e.deltaY*.002));wake();}},{passive:false});
$('#scg-select').onchange=e=>select(e.target.value);
function showAdd(){const form=$('.scg-add-form');form.hidden=false;$('[data-new-name]').focus();}
function addNode(){const type=$('[data-new-type]').value,name=$('[data-new-name]').value.trim();if(!name){$('[data-new-name]').focus();return;}if(added>=8){$('[data-result]').textContent='В этой демонстрации можно добавить до 8 объектов';$('.scg-add-form').hidden=true;return;}added++;const id='added'+added,group=type==='department'?'team':'trade',angle=added*2.39996;const n={id,name,group,type,p:[Math.cos(angle)*220,Math.sin(angle)*155,Math.sin(angle*.7)*145],r:13,desc:type==='point'?'Добавленная точка связана с продажами, складом, командой и кассой':type==='warehouse'?'Новый склад связан с торговым контуром. Перенос запасов потребует отдельной операции':'Новый отдел связан с командой и её обсуждениями. Workspace — концепция развития',sales:0,stock:0};nodes.push(n);
if(type==='point'){edge('trade',id,'Продажи точки');edge(id,'stock','Получает и списывает товар');edge(id,'staff','Ответственная команда');edge(id,'cash','Оплата');activePoint=id;}else if(type==='warehouse'){edge('trade',id,'Товарный учёт');edge(id,'stock','Возможное перемещение');}else{edge('team',id,'Структура компании');edge(id,'chat','Обсуждение задач');}
selected=id;fillSelect();panel();$('.scg-add-form').hidden=true;glows[id]=performance.now()+1000;$('[data-result]').textContent='Добавлен объект «'+name+'». '+neighbors(id).length+' связи включены в структуру';wake(reduce.matches?0:1100);}
$('[data-new-type]').onchange=e=>{const t=e.target.value;$('[data-new-name]').value={point:'Новая точка',warehouse:'Новый склад',department:'Отдел исполнения'}[t];$('[data-add-preview]').textContent={point:'Продажи · склад · команда · касса',warehouse:'Торговый контур · перемещения',department:'Команда · рабочий чат · задачи'}[t];};
function sale(){if(busy||!['webgl','canvas'].includes(root.dataset.renderState))return;const stock=byId('stock');if(stock.stock<1){$('[data-result]').textContent='На основном складе нет товара. Продажа не проведена';return;}busy=true;$('[data-action="sale"]').disabled=true;const point=byId(activePoint);const steps=[
{a:point.id,b:'stock',text:'Склад: списана 1 единица',apply(){stock.stock--;point.sales++;}},
{a:point.id,b:'cash',text:'Касса: поступило 1 500 ₽',apply(){byId('cash').cash+=1500;}},
{a:point.id,b:'staff',text:'Команда: продажа связана с сотрудником',apply(){}},
{a:'staff',b:'chat',text:'Чат: опубликовано событие продажи',apply(){byId('chat').messages++;}},
{a:'cash',b:'report',text:'Отчёт: +1 500 ₽ выручки, +600 ₽ валовой прибыли',apply(){byId('report').revenue+=1500;byId('report').profit+=600;}}
];selected=point.id;panel();$('[data-result]').textContent='Проводим демопродажу в точке «'+point.name+'»';
if(reduce.matches){steps.forEach(s=>s.apply());busy=false;$('[data-action="sale"]').disabled=false;panel();$('[data-result]').textContent='Продажа проведена: −1 товар · +1 500 ₽ в кассе · +600 ₽ валовой прибыли · сообщение в чат';wake();}else{sequence={start:performance.now(),index:-1,steps};wake(4000);}}
root.addEventListener('click',e=>{const b=e.target.closest('button[data-action]');if(!b)return;switch(b.dataset.action){case'add':showAdd();break;case'cancel-add':$('.scg-add-form').hidden=true;break;case'confirm-add':addNode();break;case'sale':sale();break;case'left':yaw-=.25;wake();break;case'right':yaw+=.25;wake();break;case'plus':zoom=Math.min(1.7,zoom+.12);wake();break;case'minus':zoom=Math.max(.6,zoom-.12);wake();break;case'home':yaw=-.22;pitch=.2;zoom=1;select('core');wake();break;}});
// The lightweight projection stays as a fallback until the 3D scene is ready.
let engine=null;
const fallbackDraw=draw;
const fallbackProject=project;
project=function(p){return engine?engine.project(p):fallbackProject(p);};
(async()=>{
let pendingRenderer=null,pendingCanvas=null;
try{
loadingTimer=setTimeout(loadFailed,12000);
const T=await import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js');
if(disposed||!root.isConnected)return;
const gl=document.createElement('canvas');gl.className='scg-webgl';gl.setAttribute('aria-hidden','true');
pendingCanvas=gl;
const renderer=new T.WebGLRenderer({canvas:gl,alpha:true,antialias:true,powerPreference:'high-performance'});
pendingRenderer=renderer;
renderer.setClearColor(0x060c12,0);renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6));
renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.35;
canvas.before(gl);
const scene=new T.Scene();scene.fog=new T.FogExp2(0x09131b,.00068);
const camera=new T.PerspectiveCamera(44,1,1,2200);camera.position.set(0,0,650);
const world=new T.Group();scene.add(world);
scene.add(new T.HemisphereLight(0xd0eee6,0x192331,2.8));
const key=new T.DirectionalLight(0xe4fff6,4.5);key.position.set(-250,300,450);scene.add(key);
const rim=new T.DirectionalLight(0x89b9ff,4);rim.position.set(350,-50,-200);scene.add(rim);
const warm=new T.PointLight(0xffb574,11000,700,2);warm.position.set(190,-100,100);scene.add(warm);
const geometries=new Set(),materials=new Set(),textures=new Set();
function geo(g){geometries.add(g);return g;}
function material(m){materials.add(m);return m;}
function metal(color=0x8a9aa6){return material(new T.MeshStandardMaterial({color,metalness:.78,roughness:.24,transparent:true,opacity:1}));}
function light(color,opacity=1){return material(new T.MeshBasicMaterial({color,transparent:true,opacity,blending:T.AdditiveBlending,depthWrite:false}));}
const sphereGeo=geo(new T.SphereGeometry(2.2,12,8));
const boxGeo=geo(new T.BoxGeometry(1,1,1));
const coreGeo=geo(new T.IcosahedronGeometry(13,1));
const nodeViews=new Map(),edgeViews=new Map();
const haloCanvas=document.createElement('canvas');haloCanvas.width=haloCanvas.height=128;
const hc=haloCanvas.getContext('2d'),gradient=hc.createRadialGradient(64,64,0,64,64,64);gradient.addColorStop(0,'rgba(220,255,243,.9)');gradient.addColorStop(.12,'rgba(153,255,210,.34)');gradient.addColorStop(.45,'rgba(110,190,210,.06)');gradient.addColorStop(1,'rgba(110,190,210,0)');hc.fillStyle=gradient;hc.fillRect(0,0,128,128);
const glowTex=new T.CanvasTexture(haloCanvas);textures.add(glowTex);
function mesh(g,m,parent,x=0,y=0,z=0){const v=new T.Mesh(g,m);v.position.set(x,y,z);parent.add(v);return v;}
function ring(parent,r,t,color,rot=[0,0,0]){const m=mesh(geo(new T.TorusGeometry(r,t,8,64)),light(color,.8),parent);m.rotation.set(...rot);return m;}
// Merge identical-material details once, retaining every vertex and transform.
// Instanced ring segments remain instanced; type-specific silhouettes are unchanged.
function mergeDetails(carrier){
 carrier.updateWorldMatrix(true,true);const inverse=carrier.matrixWorld.clone().invert(),groups=new Map();
 carrier.traverse(object=>{if(!object.isMesh||object.isInstancedMesh||Array.isArray(object.material))return;const m=object.material;
 const key=[m.type,m.color?.getHex(),m.opacity,m.transparent,m.blending,m.depthWrite,m.side,m.metalness,m.roughness,m.wireframe].join('|');
 if(!groups.has(key))groups.set(key,[]);groups.get(key).push(object);});
 for(const objects of groups.values()){
  if(objects.length<2)continue;const positions=[],normals=[],uvs=[];
  for(const object of objects){const clone=object.geometry.clone();clone.applyMatrix4(inverse.clone().multiply(object.matrixWorld));const flat=clone.index?clone.toNonIndexed():clone;
   positions.push(...flat.attributes.position.array);normals.push(...flat.attributes.normal.array);if(flat.attributes.uv)uvs.push(...flat.attributes.uv.array);else for(let i=0;i<flat.attributes.position.count;i++)uvs.push(0,0);
   if(flat!==clone)flat.dispose();clone.dispose();}
  const combined=geo(new T.BufferGeometry());combined.setAttribute('position',new T.Float32BufferAttribute(positions,3));combined.setAttribute('normal',new T.Float32BufferAttribute(normals,3));combined.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));combined.computeBoundingSphere();
  const merged=new T.Mesh(combined,objects[0].material);for(const object of objects)object.removeFromParent();carrier.add(merged);
 }
}
function buildNode(n){
const group=new T.Group();group.position.set(n.p[0],-n.p[1],-n.p[2]);world.add(group);
const color=new T.Color(colors[n.group]),base=metal(0x859298),dark=metal(0x23313e),bright=light(color,1);
const meshes=[];const carrier=new T.Group();group.add(carrier);
const moduleNode=n.type==='module',large=n.type==='core';
if(large){
 const body=mesh(coreGeo,base,carrier);body.rotation.set(.35,.2,.4);mesh(geo(new T.IcosahedronGeometry(13.35,1)),material(new T.MeshBasicMaterial({color:0xc5ffe6,wireframe:true,transparent:true,opacity:.75})),carrier);
 for(let band=0;band<3;band++){const inner=new T.Group();inner.rotation.set(.6+band*.65,band*.75,.4);carrier.add(inner);ring(inner,24+band*5,.65,0xb3e9d7);const inst=new T.InstancedMesh(boxGeo,base,40);const tmp=new T.Object3D();for(let j=0;j<40;j++){const a=j/40*Math.PI*2;tmp.position.set(Math.cos(a)*(27+band*5),Math.sin(a)*(27+band*5),0);tmp.rotation.set(0,0,a);tmp.scale.set(3,1.4,5);tmp.updateMatrix();inst.setMatrixAt(j,tmp.matrix);}inner.add(inst);}
 ring(carrier,43,.35,0x71958e,[1.25,.3,.3]);
}else if(n.type==='warehouse'){
 for(let x=-1;x<=1;x++)for(let y=0;y<2;y++)for(let z=-1;z<=1;z++){const b=mesh(boxGeo,base,carrier,x*7,y*8-4,z*7);b.scale.set(5.5,6,5.5);}
 const slab=mesh(boxGeo,dark,carrier,0,-10,0);slab.scale.set(28,2,28);ring(carrier,21,.45,color,[Math.PI/2,0,0]);
}else if(n.type==='point'){
 for(let j=0;j<4;j++){const plate=mesh(boxGeo,base,carrier,0,-8+j*5,0);plate.scale.set(20-j*3,1.5,20-j*3);plate.rotation.y=Math.PI/4;}
 const beacon=mesh(geo(new T.OctahedronGeometry(4)),bright,carrier,0,13,0);ring(carrier,19,.55,color,[Math.PI/2,0,0]);
}else if(n.type==='staff'||n.type==='department'){
 for(let j=0;j<5;j++){const a=j/5*Math.PI*2,x=Math.cos(a)*10,z=Math.sin(a)*10;mesh(geo(new T.CylinderGeometry(2.5,3.3,10,10)),base,carrier,x,0,z);mesh(geo(new T.SphereGeometry(2.7,10,8)),bright,carrier,x,8,z);}ring(carrier,20,.5,color,[Math.PI/2,0,0]);
}else if(n.type==='cash'||n.type==='report'){
 for(let j=0;j<4;j++){const h=5+j*5,b=mesh(boxGeo,base,carrier,(j-1.5)*6,h/2-10,0);b.scale.set(3.5,h,8);const cap=mesh(boxGeo,bright,carrier,(j-1.5)*6,h-9.5,0);cap.scale.set(3.5,.5,8);}ring(carrier,21,.5,color,[Math.PI/2,.2,0]);
}else if(n.type==='chat'){
 for(let j=0;j<3;j++){const plate=mesh(boxGeo,base,carrier,j*3,3-j*5,j*3);plate.scale.set(18,1,11);}ring(carrier,18,.45,color,[1.2,.2,.2]);
}else{
 mesh(geo(new T.OctahedronGeometry(12,0)),base,carrier);ring(carrier,18,.75,color,[.7,.3,.1]);ring(carrier,23,.35,color,[1.4,-.4,.8]);
 const spikes=new T.InstancedMesh(boxGeo,dark,24),tmp=new T.Object3D();for(let j=0;j<24;j++){const a=j/24*Math.PI*2;tmp.position.set(Math.cos(a)*20,Math.sin(a)*20,0);tmp.rotation.z=a;tmp.scale.set(3,1,5);tmp.updateMatrix();spikes.setMatrixAt(j,tmp.matrix);}carrier.add(spikes);
}
mergeDetails(carrier);carrier.rotation.set(.22,.45,0);
const haloMat=material(new T.SpriteMaterial({map:glowTex,color,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.6}));const halo=new T.Sprite(haloMat);halo.scale.set(large?170:95,large?170:95,1);group.add(halo);
const selection=ring(group,large?49:29,.6,0xd7fff1,[Math.PI/2,0,0]);selection.visible=false;
group.traverse(o=>{if(o.material){meshes.push(o);o.userData.nodeId=n.id;}});
let size=large?1.1:moduleNode?1.15:1.1;
const nodeMaterials=[...new Set(meshes.filter(obj=>obj!==halo).map(obj=>obj.material))];
const view={group,carrier,meshes,materials:nodeMaterials,halo,selection,opacity:1,size,birth:n.id.startsWith('added')?0:1};nodeViews.set(n.id,view);return view;
}
function buildEdge(e){const a=byId(e.a),b=byId(e.b);const pa=new T.Vector3(a.p[0],-a.p[1],-a.p[2]),pb=new T.Vector3(b.p[0],-b.p[1],-b.p[2]);const mid=pa.clone().lerp(pb,.5);mid.y+=e.a==='core'?18:30;mid.z+=22;const curve=new T.QuadraticBezierCurve3(pa,mid,pb);const isMain=e.a==='core';const mat=light(isMain?0x94dbbd:0x688eaa,isMain?.43:.21);const tube=mesh(geo(new T.TubeGeometry(curve,36,isMain?.58:.29,5,false)),mat,world);
const path=new T.BufferGeometry().setFromPoints(curve.getPoints(56));geo(path);const filament=new T.Line(path,light(0xb7e7d4,isMain?.6:.15));world.add(filament);
const packet=mesh(sphereGeo,light(0xdefff0),world);packet.visible=false;const glow=new T.Sprite(material(new T.SpriteMaterial({map:glowTex,color:0xa2ffcd,blending:T.AdditiveBlending,depthWrite:false,transparent:true,opacity:.9})));glow.scale.set(55,55,1);glow.visible=false;world.add(glow);
edgeViews.set(e.a+'|'+e.b,{curve,tube,filament,packet,glow,e});}
function ensure(){if(nodeViews.size===nodes.length&&edgeViews.size===edges.length)return;for(const n of nodes)if(!nodeViews.has(n.id))buildNode(n);for(const e of edges)if(!edgeViews.has(e.a+'|'+e.b))buildEdge(e);}
// Fine concentric precision lines define the volume below the network.
const ground=new T.Group();ground.position.y=-215;world.add(ground);
for(let j=0;j<5;j++){const r=110+j*52;ring(ground,r,.16,0x24454e,[Math.PI/2,0,0]);}
const spokes=[];for(let j=0;j<48;j++){const a=j/48*Math.PI*2;spokes.push(new T.Vector3(Math.cos(a)*105,0,Math.sin(a)*105),new T.Vector3(Math.cos(a)*320,0,Math.sin(a)*320));}const sg=geo(new T.BufferGeometry().setFromPoints(spokes));ground.add(new T.LineSegments(sg,light(0x27424c,.24)));
let oldWidth=0,oldHeight=0,oldZoom=0,oldTime=0,focus=new T.Vector3(),focusTarget=new T.Vector3();
const v3=new T.Vector3();let moving=false;
engine={
 startTransition(){oldTime=performance.now();linkSignalStart=oldTime;if(!reduce.matches)wake(2900);},
 get labelKey(){return [focus.x.toFixed(3),focus.y.toFixed(3),camera.zoom.toFixed(4)].join('|');},
 project(p){v3.set(p[0],-p[1],-p[2]).applyMatrix4(world.matrixWorld).project(camera);return{x:(v3.x*.5+.5)*width,y:(-.5*v3.y+.5)*height,z:v3.z,s:Math.min(width/760,height/640)*zoom*(selected==='core'?1:1.12)};},
 draw(now,pulse){
 ensure();const dt=Math.min(34,Math.max(0,now-(oldTime||now)));oldTime=now;const alpha=reduce.matches?1:1-Math.exp(-dt/180);
 const sizeChanged=width!==oldWidth||height!==oldHeight,projectionChanged=sizeChanged||zoom!==oldZoom;
 if(sizeChanged)renderer.setSize(width,height,false);
 if(projectionChanged){oldWidth=width;oldHeight=height;oldZoom=zoom;const scale=Math.min(width/760,height/640)*zoom;camera.fov=2*Math.atan(height/(2*650*scale))*180/Math.PI;camera.aspect=width/height;}
 world.rotation.set(pitch,-yaw,0,'XYZ');
 const sel=byId(selected);focusTarget.set(0,0,0);if(selected!=='core'){focusTarget.set(sel.p[0],-sel.p[1],-sel.p[2]).applyEuler(world.rotation).multiplyScalar(-.38);}focusTarget.x-=width>760?55:0;focusTarget.y-=40;
 focus.lerp(focusTarget,alpha);world.position.copy(focus);world.updateMatrixWorld();moving=focus.distanceTo(focusTarget)>.25;const targetZoom=selected==='core'?1:1.12,previousZoom=camera.zoom;camera.zoom+=(targetZoom-camera.zoom)*alpha;if(Math.abs(targetZoom-camera.zoom)>.001)moving=true;if(projectionChanged||Math.abs(camera.zoom-previousZoom)>.00001)camera.updateProjectionMatrix();
 const adjacent=new Set([selected,...neighbors(selected).map(o=>o.node.id)]);
 for(const n of nodes){const view=nodeViews.get(n.id),active=selected==='core'||adjacent.has(n.id);const goal=active?1:.14;view.opacity+=(goal-view.opacity)*alpha;if(Math.abs(goal-view.opacity)>.015)moving=true;
 view.birth=Math.min(1,view.birth+(reduce.matches?1:dt/700));if(view.birth<1)moving=true;const growth=1-Math.pow(1-view.birth,3);view.group.scale.setScalar(view.size*growth);
 view.selection.visible=n.id===selected;view.selection.rotation.z=yaw*.25;
 for(const m of view.materials){if(m&&m.transparent){const opacity=view.opacity*(m.isMeshStandardMaterial?1:.75);if(Math.abs(m.opacity-opacity)>.00001)m.opacity=opacity;}}
 view.halo.material.opacity=(n.id===selected?.85:((glows[n.id]||0)>now?.95:.3))*view.opacity;
 }
 for(const view of edgeViews.values()){const related=selected==='core'||view.e.a===selected||view.e.b===selected;const running=pulse&&((pulse.a===view.e.a&&pulse.b===view.e.b)||(pulse.a===view.e.b&&pulse.b===view.e.a));const target=running?.95:related?(view.e.a==='core'?.48:.32):.035;view.tube.material.opacity+=(target-view.tube.material.opacity)*alpha;view.filament.material.opacity=target;const signal=linkSignal(view.e,now);view.packet.visible=Boolean(running||signal);view.glow.visible=Boolean(running||signal);if(running||signal){const t=running?(pulse.a===view.e.a?pulse.t:1-pulse.t):signal.t;view.curve.getPoint(t,view.packet.position);view.glow.position.copy(view.packet.position);const strength=running?1:signal.opacity;view.packet.material.opacity=strength;view.glow.material.opacity=strength*.65;view.glow.scale.setScalar(running?55:32);}}
 renderer.render(scene,camera);return moving;
 },
 destroy(){renderer.dispose();for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();gl.remove();}
};
gl.addEventListener('webglcontextlost',e=>{e.preventDefault();const failed=engine;engine=null;gl.hidden=true;if(failed)failed.destroy();loadFailed();wake();});
$('[data-caption]').textContent='Выберите объект — пространство раскроет его связи';

ensure();renderer.compile(scene,camera);engine.draw(performance.now(),null);clearTimeout(loadingTimer);setRenderState('webgl');pendingRenderer=null;pendingCanvas=null;wake(700);
}catch(error){if(engine){engine.destroy();engine=null;}else{pendingRenderer?.dispose();pendingCanvas?.remove();}loadFailed();}
})();
draw=function(now){
 if(!engine){if(root.dataset.renderState==='canvas')fallbackDraw(now);return;}
 const pulse=advanceSequence(now);
 const moving=engine.draw(now,pulse);
 const labelsKey=[selected,hover,nodes.length,width,height,zoom,yaw,pitch,engine.labelKey].join('|');
 if(moving&&!reduce.matches)wake(150);
 if(labelsKey===lastLabelsKey)return;lastLabelsKey=labelsKey;
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
 projected=nodes.map(n=>({...n,...engine.project(n.p),hit:Math.max(20,n.r*1.2)}));
 const related=new Set([selected,...neighbors(selected).map(x=>x.node.id)]);
 const priority=[...projected].sort((a,b)=>((b.id===selected?10:0)+(b.type==='module'?3:0))-((a.id===selected?10:0)+(a.type==='module'?3:0)));
 const boxes=[];
 for(const n of priority){if(selected!=='core'&&!related.has(n.id)&&n.id!==hover)continue;ctx.font=(n.id===selected?'500 ':'400 ')+(n.type==='core'?15:12)+'px Arial';const tw=ctx.measureText(n.name).width;const offset=(n.type==='core'?46:27)*Math.min(width/760,height/640)*zoom;const choices=[[n.x+offset+10,n.y+4],[n.x-tw-offset-10,n.y+4],[n.x-tw/2,n.y+offset+21],[n.x-tw/2,n.y-offset-15]];let placed=null;
 for(const[x,y]of choices){const b={x,y:y-11,w:tw+4,h:18};if(x<10||x+tw>width-10||y<185||y>height-98)continue;if(width>760&&x+tw>width-243&&y>215)continue;if(boxes.some(v=>b.x<v.x+v.w+8&&b.x+b.w+8>v.x&&b.y<v.y+v.h+8&&b.y+b.h+8>v.y))continue;placed={x,y,b};break;}
 if(placed){boxes.push(placed.b);ctx.strokeStyle='#081017';ctx.lineWidth=4;ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.strokeText(n.name,placed.x,placed.y);ctx.fillStyle=n.id===selected?'#eaffed':'#b3c7ce';ctx.fillText(n.name,placed.x,placed.y);ctx.strokeStyle='#57717c';ctx.lineWidth=.5;ctx.beginPath();ctx.moveTo(placed.x,placed.y+5);ctx.lineTo(placed.x+Math.min(28,tw),placed.y+5);ctx.stroke();}}
 if(moving&&!reduce.matches)wake(150);
};

const disposedObserver=new MutationObserver(()=>{
 if(root.isConnected)return;
 disposed=true;clearTimeout(loadingTimer);
 disposedObserver.disconnect();observer.disconnect();io.disconnect();
 if(resizeFrame){cancelAnimationFrame(resizeFrame);resizeFrame=0;}
 if(raf){cancelAnimationFrame(raf);raf=0;}
 if(engine){engine.destroy();engine=null;}
});
disposedObserver.observe(document.documentElement,{childList:true,subtree:true});
fillSelect();panel();resize();
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(raf)cancelAnimationFrame(raf);raf=0;}else wake();});
addEventListener('pagehide',event=>{if(raf)cancelAnimationFrame(raf);raf=0;if(resizeFrame)cancelAnimationFrame(resizeFrame);resizeFrame=0;if(!event.persisted){disposed=true;clearTimeout(loadingTimer);observer.disconnect();io.disconnect();disposedObserver.disconnect();if(engine){engine.destroy();engine=null;}}});
addEventListener('pageshow',event=>{if(event.persisted)scheduleResize();});
})();

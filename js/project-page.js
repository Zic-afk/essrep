(() => {
  // A preview is not a visit: record exploration only on the project page.
  const visitedId=location.pathname.split('/').pop().replace(/^project-/,'').replace(/\.html$/,'');
  if(['wearninglords','scandere','gophoto','giovanna'].includes(visitedId))try{
    const saved=JSON.parse(localStorage.getItem('giovanna-explored-v1')||'[]');
    const ids=Array.isArray(saved)?saved:[];
    localStorage.setItem('giovanna-explored-v1',JSON.stringify([...new Set([...ids,visitedId])]));
  }catch{}
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let overlay=null,animation=null,leaving=false;
  const cloudMotions=[];
  function driftClouds(cloud,arriving,duration){
    if(reduced)return;
    cloud.querySelectorAll('.cloud-bank,.cloud-core').forEach((layer,index)=>{
      const distance=24+index*12;
      const frames=[{transform:'translate3d(0,0,0) scale(1.04)'},{transform:`translate3d(${index%2?-distance:distance}%,${index%2?12:-10}%,0) scale(1.18)`}];
      cloudMotions.push(layer.animate(arriving?frames:[...frames].reverse(),{duration,easing:'cubic-bezier(.22,.61,.36,1)',fill:'both'}));
    });
  }
  function clearClouds(){cloudMotions.splice(0).forEach(motion=>motion.cancel());if(animation)animation.cancel();if(overlay)overlay.remove();overlay=null;animation=null;}
  function clouds(){
    clearClouds();overlay=document.createElement('div');overlay.className='cloud-curtain is-active';overlay.setAttribute('aria-hidden','true');overlay.innerHTML='<div class="cloud-bank cloud-bank-a"></div><div class="cloud-bank cloud-bank-b"></div><div class="cloud-core"></div>';document.body.append(overlay);return overlay;
  }
  // Show the arrival only after the deliberate orbital flight, not on direct links.
  let arrival=false;try{arrival=sessionStorage.getItem('esscale-arrival')==='yes';sessionStorage.removeItem('esscale-arrival');}catch{}
  if(arrival&&!reduced){
    document.body.classList.add('orbital-arrival');
    const cloud=overlay||clouds();driftClouds(cloud,true,900);animation=cloud.animate([{opacity:1,transform:'scale(1)',backgroundColor:'#d6e3cd'},{opacity:0,transform:'scale(1.6)',backgroundColor:'transparent'}],{duration:900,easing:'cubic-bezier(.22,.61,.36,1)'});
    const current=animation;current.finished.then(()=>{if(animation===current)clearClouds();},()=>{});
  }
  document.addEventListener('click',async event=>{
    const link=event.target.closest('a');
    if(!link||event.defaultPrevented||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||link.target==='_blank'||link.hasAttribute('download'))return;
    const destination=new URL(link.href);
    if(destination.origin!==location.origin||!destination.pathname.endsWith('/index.html'))return;
    event.preventDefault();if(leaving)return;leaving=true;
    const project=location.pathname.split('/').pop().replace(/^project-/,'').replace(/\.html$/,'');
    destination.searchParams.set('orbit','return');destination.searchParams.set('project',project);
    if(!reduced){
      const cloud=clouds();driftClouds(cloud,false,700);animation=cloud.animate([{opacity:0,transform:'scale(1.6)',backgroundColor:'transparent'},{opacity:.6,offset:.45},{opacity:1,transform:'scale(1)',backgroundColor:'#d6e3cd'}],{duration:700,easing:'cubic-bezier(.4,0,.6,1)',fill:'forwards'});
      try{await animation.finished;}catch{return;}
    }
    location.assign(destination.href);
  });
  addEventListener('pageshow',event=>{if(event.persisted){clearClouds();leaving=false;}});
})();

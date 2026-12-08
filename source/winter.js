'use strict';
(() => {
  const KEY='kripton_lab_winter_settings_v3',START=Date.parse('2026-12-01T00:00:00+03:00'),NY=Date.parse('2027-01-01T00:00:00+03:00'),END=Date.parse('2027-01-15T00:00:00+03:00');
  const modes=new Set(['auto','winter','standard']),keys=['snow','motion','lights','frost','landscape'];
  const defaults=()=>({theme:'auto',snow:true,motion:true,motionOverride:false,lights:true,frost:true,landscape:true});
  let state=defaults();
  try{
    const raw=localStorage.getItem(KEY);
    if(raw!==null){const saved=JSON.parse(raw);if(saved&&typeof saved==='object'){if(modes.has(saved.theme))state.theme=saved.theme;for(const key of keys)if(typeof saved[key]==='boolean')state[key]=saved[key];if(typeof saved.motionOverride==='boolean')state.motionOverride=saved.motionOverride;}}
    else{const theme=localStorage.getItem('kripton_lab_theme_v1'),snow=localStorage.getItem('kripton_lab_snow_v2');if(modes.has(theme))state.theme=theme;if(snow==='off')state.snow=false;if(snow==='calm')state.motion=false;}
  }catch{}
  const reduced=typeof window.matchMedia==='function'?window.matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
  const modeAt=now=>state.theme==='auto'?(now>=START&&now<END?'winter':'standard'):state.theme;
  const moving=()=>state.motion&&(!reduced.matches||state.motionOverride);
  function apply(now){const d=document.documentElement.dataset;d.kr36Theme=modeAt(now);for(const k of keys)d['kr36'+k[0].toUpperCase()+k.slice(1)]=(k==='motion'?moving():state[k])?'on':'off';d.kr36PageHidden=String(Boolean(document.hidden));}
  function save(){try{localStorage.setItem(KEY,JSON.stringify(state));return true;}catch{return false;}}
  apply(Date.now());
  function initialize(){
    const byId=id=>document.getElementById(id);
    const panel=byId('kr36-season'),select=byId('kr36-theme-select'),title=byId('kr36-season-title'),time=byId('kr36-season-time'),kicker=byId('kr36-season-kicker'),note=byId('kr36-switch-note'),reset=byId('kr36-reset-theme');
    if(!panel||!select||!title||!time||!kicker||!note||!reset)return;
    const buttons=[...panel.querySelectorAll('[data-kr36-effect]')];let storageFailed=false;
    function refresh(){
      const now=Date.now(),winter=modeAt(now)==='winter';apply(now);select.value=state.theme;
      kicker.textContent='ОФОРМЛЕНИЕ САЙТА';
      title.textContent='Настройки оформления';
      if(!winter)time.textContent='Зимние эффекты сохранены и включатся вместе с зимней темой.';
      else if(now<NY){const m=Math.max(0,Math.ceil((NY-now)/60000));time.textContent='До 2027 года: '+Math.floor(m/1440)+' д. '+Math.floor(m%1440/60)+' ч. '+m%60+' мин. · МСК';}
      else if(now<END)time.textContent='С Новым 2027 годом! Автоматическая зимняя тема до 14 января включительно.';
      else time.textContent='Зимняя тема включена вручную.';
      for(const b of buttons){const k=b.dataset.kr36Effect;if(!keys.includes(k))continue;const active=winter&&(k==='motion'?state.snow&&moving():state[k]);b.disabled=false;b.setAttribute('aria-checked',String(active));b.querySelector('.kr36-switch-state').textContent=active?'ВКЛ':'ВЫКЛ';}
      note.textContent=(storageFailed?'Браузер не сохраняет настройки. ':'')+(!winter?'Нажми любой эффект, чтобы включить новогоднее оформление.':!state.snow?'Снег выключен. Нажми «Движение снега», чтобы включить его вместе со снегопадом.':reduced.matches&&!state.motionOverride?'Windows или браузер ограничивает анимации. Нажми «Движение снега», чтобы разрешить её на этом сайте.':'Эффекты не влияют на прогресс и награды. Настройки только в этом браузере.');
    }
    function persist(){storageFailed=!save();refresh();}
    select.addEventListener('change',()=>{if(modes.has(select.value)){state.theme=select.value;persist();}});
    for(const b of buttons)b.addEventListener('click',()=>{const k=b.dataset.kr36Effect;if(!keys.includes(k))return;const winter=modeAt(Date.now())==='winter';const active=winter&&(k==='motion'?state.snow&&moving():state[k]);if(!winter)state.theme='winter';if(k==='motion'){state.motion=!active;state.motionOverride=!active;if(!active)state.snow=true;}else{state[k]=!active;}persist();});
    reset.addEventListener('click',()=>{state=defaults();persist();});
    for(const b of document.querySelectorAll('[data-kr36-idea]'))b.addEventListener('click',()=>{
      const category=byId('suggestion-category'),subject=byId('suggestion-title'),detail=byId('suggestion-detail'),preview=byId('suggestion-preview'),status=byId('suggestion-status');
      if(!category||!subject||!detail||!preview||!status)return;
      category.value=b.dataset.category;subject.value=b.dataset.title.slice(0,80);detail.value=b.dataset.detail.slice(0,180);preview.hidden=true;
      status.textContent='Идея добавлена в форму. Уточни детали и подготовь сообщение для Twitch.';
      subject.focus({preventScroll:true});byId('suggestion-form')?.scrollIntoView({behavior:reduced.matches?'auto':'smooth',block:'center'});
    });
    refresh();panel.hidden=false;let timer=setInterval(refresh,60000);
    window.addEventListener('pagehide',()=>clearInterval(timer));window.addEventListener('pageshow',()=>{clearInterval(timer);refresh();timer=setInterval(refresh,60000);});
    document.addEventListener('visibilitychange',refresh);
    if(typeof reduced.addEventListener==='function')reduced.addEventListener('change',refresh);else if(typeof reduced.addListener==='function')reduced.addListener(refresh);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initialize,{once:true});else initialize();
})();

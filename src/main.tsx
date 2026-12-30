import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { applyAppIconToDocument, getStoredAppIconId } from './utils/appIcons';

const ACTIVE_CACHE = 'ngwe-sayin-finance-v34';

applyAppIconToDocument(getStoredAppIconId());

if ('caches' in window) {
  caches
    .keys()
    .then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('ngwe-sayin-finance-') && k !== ACTIVE_CACHE)
          .map((k) => caches.delete(k))
      )
    )
    .catch(() => {
      // ignore cache cleanup issues
    });
}

if ('serviceWorker' in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    // Only auto-reload when the user explicitly triggered an update
    if ((window as unknown as { __swUserReload?: boolean }).__swUserReload) {
      refreshing = true;
      window.location.reload();
    }
  });

  const notifyWaiting = (reg: ServiceWorkerRegistration) => {
    if (reg.waiting && navigator.serviceWorker.controller) {
      window.dispatchEvent(new CustomEvent('app-sw-update', { detail: { registration: reg } }));
    }
  };

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        notifyWaiting(reg);

        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed') {
              notifyWaiting(reg);
            }
          });
        });

        reg.update().catch(() => {});

        // Re-check for new builds whenever user switches back to the app on mobile
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {
        // Service worker registration skipped in restricted preview contexts
      });
  });
}

createRoot(document.getElementById('root')!).render(<App />);

const vv = window.visualViewport;
let kbRaf = 0;
const isEditableEl = (el: Element | null): boolean => {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'TEXTAREA' || tag === 'INPUT' || (el as HTMLElement).isContentEditable;
};

const syncViewport = () => {
  cancelAnimationFrame(kbRaf);
  kbRaf = requestAnimationFrame(() => {
    const h = vv ? vv.height : window.innerHeight;
    const top = vv ? vv.offsetTop : 0;
    const kbH = Math.max(0, window.innerHeight - h - top);
    const s = document.documentElement.style;
    s.setProperty('--app-h', h + 'px');
    s.setProperty('--app-top', top + 'px');
    s.setProperty('--kb-h', kbH + 'px');

    const active = document.activeElement;
    const isMobile = window.innerWidth < 769;
    const activeEditable = isEditableEl(active);
    const novaDialog = document.querySelector('.nova-dialog');
    const inNova = Boolean(novaDialog && active && novaDialog.contains(active));
    const kbOpen = isMobile && ((activeEditable && kbH > 120) || (active?.tagName === 'TEXTAREA'));

    document.body.classList.toggle('kb-open', kbOpen);
    document.body.classList.toggle('nova-kb-lock', kbOpen && Boolean(novaDialog));

    // Only keep Nova's internal composer scrolled into view; never hijack main page scroll
    if (kbOpen && inNova && novaDialog) {
      window.scrollTo(0, 0);
      novaDialog.querySelectorAll('[class*=overflow-y]').forEach((el) => {
        const e = el as HTMLElement;
        if (e.scrollHeight - e.scrollTop - e.clientHeight < 500) {
          e.scrollTop = e.scrollHeight;
        }
      });
    }
  });
};

vv?.addEventListener('resize', syncViewport);
vv?.addEventListener('scroll', syncViewport);
window.addEventListener('resize', syncViewport);
window.addEventListener('orientationchange', () => setTimeout(syncViewport, 150));
document.addEventListener('focusin', () => {
  syncViewport();
  setTimeout(syncViewport, 120);
  setTimeout(syncViewport, 320);
});
document.addEventListener('focusout', () => {
  setTimeout(syncViewport, 120);
  setTimeout(syncViewport, 300);
});
document.addEventListener('input', (ev) => {
  const t = ev.target as HTMLTextAreaElement;
  if (t && t.tagName === 'TEXTAREA') {
    t.style.height = 'auto';
    t.style.height = Math.min(t.scrollHeight, 132) + 'px';
  }
});
syncViewport();

// Bugfix round (preserves calculations/CRUD/Undo/CSV/JSON/Supabase sync)
(() => {
 const st=document.createElement('style');st.textContent='[role=dialog]{animation-duration:.12s!important;transition-duration:.12s!important}input[type=checkbox]{width:1.25rem;height:1.25rem;accent-color:#0891b2}body{word-break:break-word;line-height:1.55}p,span,button,h1,h2,h3{overflow-wrap:break-word}@media(min-width:768px){.fixed.bottom-24,.fixed.bottom-28{top:1rem!important;bottom:auto!important;right:1rem!important;left:auto!important}}@media(max-width:767px){.fixed.bottom-24,.fixed.bottom-28{top:1rem!important;bottom:auto!important;left:50%!important;right:auto!important;transform:translateX(-50%)}}button .truncate{white-space:normal!important;text-overflow:clip!important}';document.head.appendChild(st);
 const digits=(s:string)=>s.replace(/[\u1040-\u1049]/g,(c)=>String(c.charCodeAt(0)-0x1040));
 const toast=(msg:string)=>{const d=document.createElement('div');d.textContent=msg;d.style.cssText='position:fixed;top:16px;right:16px;z-index:9999;background:#164e63;color:#fff;padding:12px 16px;border-radius:12px;max-width:min(92vw,420px)';if(innerWidth<768){d.style.left='50%';d.style.right='auto';d.style.transform='translateX(-50%)'}document.body.appendChild(d);setTimeout(()=>d.remove(),4500)};
 const fixText=()=>{const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n:Node|null;while((n=w.nextNode())){const p=n.parentElement?.tagName;if(p==='SCRIPT'||p==='STYLE'||p==='TEXTAREA'||p==='INPUT')continue;const t=n.textContent||'';const v=digits(t).replace(/-0(?=\s*(ကျပ်|Ks|\s|$))/g,'0').replace(/သော့ခပ်ခြင်း/g,'သော့ခတ်ခြင်း');if(v!==t)n.textContent=v}};
 const addOnce=(anchor:Element|null,key:string,segments:Array<{text:string;color?:string}>)=>{if(!anchor||document.querySelector('[data-fix="'+key+'"]'))return;const d=document.createElement('div');d.setAttribute('data-fix',key);segments.forEach((seg)=>{const s=document.createElement('span');if(seg.color)s.style.color=seg.color;s.textContent=seg.text;d.appendChild(s)});d.style.cssText='font-size:12px;opacity:.9;padding:6px 4px;line-height:1.6';anchor.parentElement?.insertBefore(d,anchor.nextSibling)};
 const scan=()=>{try{fixText();const btns=[...document.querySelectorAll('button')];
  const demoLoaded=/(Demo data|နမူနာဒေတာ)\s*ရှိနေပါသည်/.test(document.body.innerText)||btns.some(b=>/(Demo data|နမူနာဒေတာ)\s*ဖျက်ရန်\s*\([1-9]/.test(b.textContent||''));
  btns.forEach(b=>{if(/(Demo data|နမူနာဒေတာ)\s*ထည့်ရန်|Load demo/.test(b.textContent||'')){(b as HTMLButtonElement).disabled=demoLoaded;(b as HTMLButtonElement).style.opacity=demoLoaded?'.45':'1'}});
  const novaOpen=Boolean(document.querySelector('[role="dialog"][aria-label="Nova Assistant"]'));
  document.querySelectorAll<HTMLElement>('[data-quick-action-bar]').forEach((bar)=>{bar.style.visibility='visible';});
  if(!novaOpen){document.body.classList.remove('nova-kb-lock');}
  const heads=[...document.querySelectorAll('h1,h2,h3,div,span')];
  addOnce(heads.find(e=>e.textContent?.trim()==='ပိုက်ဆံအိတ်အလိုက် ခွဲဝေမှု')||null,'wallet-legend',[{text:'■',color:'#34d399'},{text:' အပေါင်း  '},{text:'■',color:'#fb7185'},{text:' အနုတ် (0 အောက်)'}]);
  addOnce(heads.find(e=>e.textContent?.trim()==='အမျိုးအစားအလိုက် အသုံးစရိတ်')||null,'donut-legend',[{text:'အမျိုးအစားအလိုက် အရောင်ခွဲ · အလယ်တွင် စုစုပေါင်း အသုံးစရိတ်'}]);
  addOnce(heads.find(e=>e.textContent?.trim()==='နေ့စဉ် ငွေစီးဆင်းမှု လမ်းကြောင်း')||null,'daily-legend',[{text:'■',color:'#34d399'},{text:' ဝင်ငွေ  '},{text:'■',color:'#fb7185'},{text:' ထွက်ငွေ · ရက်စဉ်အဆက်မပြတ် (မရှိသောရက် = 0)'}]);
  addOnce(heads.find(e=>/ပြက္ခဒိန်/.test(e.textContent||'')&&e.tagName.startsWith('H'))||null,'cal-legend',[{text:'သန်း = 1,000,000 ကျပ် · သိန်း = 100,000 ကျပ်'}]);
  const pw=document.querySelector('input[type=password]') as HTMLInputElement|null;
  if(pw&&!document.querySelector('[data-fix=forgot]')){const b=document.createElement('button');b.type='button';b.setAttribute('data-fix','forgot');b.textContent='စကားဝှက် မေ့သွားပါသလား? / Forgot Password';b.style.cssText='display:block;margin:8px 0;color:#22d3ee;font-size:13px';b.onclick=async()=>{const email=(document.querySelector('input[type=email]') as HTMLInputElement|null)?.value?.trim();if(!email){toast('အီးမေးလ် အရင်ထည့်ပါ / Enter your email first');return}let key='';for(let i=0;i<localStorage.length;i++){const v=localStorage.getItem(localStorage.key(i)||'')||'';const m=v.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);if(m){key=m[0];break}}try{const r=await fetch('https://byhocfzwlbhzmkusnflx.supabase.co/auth/v1/recover',{method:'POST',headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key},body:JSON.stringify({email})});toast(r.ok?'စကားဝှက် ပြန်သတ်မှတ်ရန် အီးမေးလ် ပို့ပြီးပါပြီ':'မပို့နိုင်ပါ — အီးမေးလ် စစ်ဆေးပါ')}catch{toast('မပို့နိုင်ပါ — အင်တာနက် စစ်ဆေးပါ')}};pw.parentElement?.appendChild(b);const g=document.createElement('div');g.textContent='Google sign-in: Supabase provider မဖွင့်ရသေးသောကြောင့် မရသေးပါ။';g.style.cssText='font-size:12px;opacity:.75';pw.parentElement?.appendChild(g)}
 }catch{}};
 new MutationObserver(()=>{clearTimeout((window as unknown as { __fixT?: number }).__fixT);(window as unknown as { __fixT?: number }).__fixT=window.setTimeout(scan,120)}).observe(document.documentElement,{childList:true,subtree:true});
 setTimeout(scan,600);setInterval(scan,3000);
})();

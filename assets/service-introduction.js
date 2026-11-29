/* Optional viewport reveals; the complete introduction is readable without JS. */
(()=>{'use strict';
 const page=document.getElementById('snote-introduction');if(!page)return;
 const items=[...page.querySelectorAll('[data-login-reveal]')],motion=window.matchMedia?.('(prefers-reduced-motion: reduce)');let observer;
 const reveal=item=>{item.classList.remove('is-pending');item.classList.add('is-revealed');observer?.unobserve(item);};
 const showAll=()=>{observer?.disconnect();page.classList.remove('snote-intro-motion');for(const item of items)reveal(item);};
 if(!items.length||!('IntersectionObserver'in window)||motion?.matches)return;
 try{
  observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting)reveal(entry.target);},{rootMargin:'0px 0px -4% 0px',threshold:.1});
  page.classList.add('snote-intro-motion');
  for(const item of items){const bounds=item.getBoundingClientRect();if(bounds.top<window.innerHeight&&bounds.bottom>0)reveal(item);else{item.classList.add('is-pending');observer.observe(item);}}
  page.addEventListener('focusin',event=>{const item=event.target.closest?.('[data-login-reveal]');if(item)reveal(item);});
  motion?.addEventListener?.('change',event=>{if(event.matches)showAll();});
  window.addEventListener('beforeprint',showAll);
 }catch{showAll();}
})();

/* Reparent account controls instead of duplicating their authenticated state. */
(()=>{'use strict';
 if(window.SnoteMobileNavigation)return;
 const profile=document.getElementById('snote-profile-dropdown'),drawer=document.getElementById('mobile-drawer'),body=drawer?.querySelector('.mobile-drawer-body'),trigger=document.getElementById('mobile-menu-trigger');
 if(!profile||!body||!trigger)return;
 const media=matchMedia('(max-width:760px)'),home=document.createComment('profile controls desktop position'),slot=document.createElement('div');slot.className='snote-mobile-profile-slot';
 profile.before(home);body.prepend(slot);slot.hidden=true;
 const closeProfile=()=>window.snoteCloseProfileMenu?.(false);
 function place(){
  closeProfile();
  if(media.matches){slot.hidden=false;if(profile.parentNode!==slot)slot.append(profile);window.snoteCloseCalculator?.();}
  else{if(document.body.classList.contains('mobile-drawer-visible'))window.closeMobileDrawer?.();if(home.parentNode&&profile.parentNode!==home.parentNode)home.parentNode.insertBefore(profile,home.nextSibling);slot.hidden=true;}
 }
 function syncDrawer(){
  if(!media.matches)return;
  if(!document.body.classList.contains('mobile-drawer-visible')){closeProfile();return;}
  const focused=document.activeElement;
  if(drawer.contains(focused)&&focused.getClientRects().length)return;
  const next=[...drawer.querySelectorAll('nav button.active'),profile.querySelector('button'),...drawer.querySelectorAll('nav button')].find(node=>node&&!node.disabled&&node.getClientRects().length);next?.focus({preventScroll:true});
 }
 // A profile action opens another surface; release the menu's focus trap first.
 drawer.addEventListener('click',event=>{if(media.matches&&event.target.closest?.('#snote-profile-menu [role="menuitem"]')){closeProfile();window.closeMobileDrawer?.();}},true);
 const observer=new MutationObserver(syncDrawer);observer.observe(document.body,{attributes:true,attributeFilter:['class']});
 if(media.addEventListener)media.addEventListener('change',place);else media.addListener(place);
 window.SnoteMobileNavigation=Object.freeze({refresh:place});place();
})();

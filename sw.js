// Avisos de la Oficina Unclick. No guarda copias de la página (no hay caché).
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch{d={body:e.data&&e.data.text()}}
  e.waitUntil(self.registration.showNotification(d.title||'Oficina Unclick',{body:d.body||'',icon:'icon-192.png',badge:'icon-192.png',tag:d.tag||undefined,data:{url:d.url||'./'}}))});
// Al tocar el aviso: si apunta a MIA (u otro sitio), abre ese enlace; si apunta a la oficina, la enfoca en la sección indicada.
self.addEventListener('notificationclick',e=>{e.notification.close();const url=(e.notification.data&&e.notification.data.url)||'./',abs=new URL(url,self.registration.scope).href;
  if(!abs.startsWith(self.registration.scope)){e.waitUntil(self.clients.openWindow(abs));return}
  const go=(abs.split('#')[1]||'');
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(c=>{const w=c.find(x=>x.url.startsWith(self.registration.scope));
    if(w){if(go)w.postMessage({go});return w.focus()}return self.clients.openWindow(abs)}))});

// Works offline, and offers to stay on this computer. Neither happens while the app is only shown inside the page about it.
if (window.top === window) {
  navigator.serviceWorker?.register('../../../../web/sw.js', { updateViaCache: 'none' }).catch(() => {});
  const box = document.getElementById('install'), [yes, no] = box.querySelectorAll('button');
  let offer = null;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    offer = event;
    box.hidden = sessionStorage.later === 'yes';
  });
  window.addEventListener('appinstalled', () => { box.hidden = true; });
  yes.onclick = async () => { box.hidden = true; await offer?.prompt(); offer = null; };
  no.onclick = () => { box.hidden = true; sessionStorage.later = 'yes'; };
}

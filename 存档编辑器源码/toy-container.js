/* The Bilibili App reports physical edge insets in CSS pixels. */
(() => {
  'use strict';
  const root = document.documentElement;
  const edges = ['top', 'right', 'bottom', 'left'];
  const inApp = /BiliApp/i.test(navigator.userAgent);
  const previewParams = new URLSearchParams(location.search);
  const mobilePreview = !inApp &&
    /(^|\.)(bilibili\.com|bilibilitoy\.com)$/i.test(location.hostname) &&
    location.pathname.startsWith('/toy/preview/') &&
    previewParams.get('preview') === '1' && previewParams.get('mobile') === '1';
  // The publisher draws its status bar and capsule outside the iframe.
  const previewTop = mobilePreview ? 96 : 0;
  let disconnect;

  function apply(state) {
    const area = state?.safeArea;
    if (!area || !edges.every(edge => Number.isFinite(area[edge]) && area[edge] >= 0)) return;
    for (const edge of edges) {
      const inset = edge === 'top' ? Math.max(area.top, previewTop) : area[edge];
      root.style.setProperty('--toy-' + edge, inset + 'px');
    }
    root.setAttribute('data-toy-container', '');
  }

  if (mobilePreview) apply({ safeArea: { top: 0, right: 0, bottom: 0, left: 0 } });

  function connect() {
    const sdk = window.toy;
    if (!sdk || disconnect) return;
    let revision = 0;
    let off;

    async function read() {
      const current = ++revision;
      try {
        const state = await sdk.getContainerState();
        if (current === revision && state?.safeArea) {
          apply(state);
          if (!off) window.addEventListener('resize', read);
        }
      } catch {
        // Ordinary browsers do not have a Toy container.
      }
    }

    read();
    try {
      off = sdk.onContainerChange(state => {
        ++revision; // A late initial read must not overwrite a rotation event.
        apply(state);
      });
    } catch {
      // If only the one-shot API works, read() installs the resize fallback.
    }
    disconnect = () => {
      ++revision;
      off?.();
      window.removeEventListener('resize', read);
    };
  }

  // Use an existing host/preview SDK when available. Load the official SDK
  // on Toy pages without making local files depend on the network.
  if (window.toy) {
    connect();
  } else if (location.protocol !== 'file:' && (root.hasAttribute('data-toy-package') ||
      /(^|\.)(bilibili\.com|hdslb\.com)$/i.test(location.hostname) || inApp)) {
    const script = document.createElement('script');
    script.src = 'https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js';
    script.async = true;
    script.addEventListener('load', connect, { once: true });
    document.head.append(script);
  }
  window.addEventListener('pagehide', () => {
    disconnect?.();
    disconnect = undefined;
  });
  window.addEventListener('pageshow', connect);
})();

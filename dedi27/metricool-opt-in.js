(() => {
  'use strict';
  // Ne pas activer automatiquement à la publication de DEDI27.
  const ENABLED = false;
  const HOST = 'https://dedicalivres.fr';
  if (!ENABLED || location.origin !== HOST || location.hash) return;
  if ([...new URLSearchParams(location.search).keys()].some(key => ![
    'id', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content',
  ].includes(key))) return;

  const TRACKER = 'https://tracker.metricool.com/resources/be.js';
  const BRAND = '74d703d3a24a0a4f97f684e51f9327a5';
  let requested = false;
  let granted = false;
  document.addEventListener('dedicalivres:analytics-consent', (event) => {
    granted = event.detail?.metricool === true;
    if (!granted || requested) return;
    requested = true;
    const script = document.createElement('script');
    script.src = TRACKER;
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.addEventListener('load', () => {
      if (granted && typeof window.beTracker?.t === 'function') window.beTracker.t({ hash: BRAND });
    }, { once: true });
    document.head.append(script);
  });
})();

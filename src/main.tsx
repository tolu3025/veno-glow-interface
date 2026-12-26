import React from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import '@fortawesome/fontawesome-free/css/all.min.css';
import App from './App.tsx';
import './index.css';

const APP_VERSION = '1.0.16';
console.log(`Veno App Version: ${APP_VERSION}`);

// Force installed PWAs on web to pull the latest service worker & UI immediately
if (!Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  let reloadedForSw = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadedForSw) return;
    reloadedForSw = true;
    window.location.reload();
  });

  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      registrations.forEach((reg) => {
        reg.update().catch(() => {});
      });
    })
    .catch(() => {});
}

// Clear stale legacy caches when version bumps
if (localStorage.getItem('app_version') !== APP_VERSION) {
  localStorage.setItem('app_version', APP_VERSION);
  if (!Capacitor.isNativePlatform() && 'caches' in window) {
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

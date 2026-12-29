import React, { useEffect } from 'react';
import type { ServerWsEvent } from '@matrixhub/shared';
import { api, getAuthToken, setAuthToken } from './api/client';
import { useAppStore } from './store/useAppStore';
import { AppShell } from './components/layout/AppShell';
import { PairModal, PairingGate } from './components/pairing/PairModal';
import { HomePage } from './pages/HomePage';
import { ModelsPage } from './pages/ModelsPage';
import { StudioPage } from './pages/StudioPage';
import { WorkflowsPage } from './pages/WorkflowsPage';
import { GalleryPage } from './pages/GalleryPage';
import { SettingsPage } from './pages/SettingsPage';

export const App: React.FC = () => {
  const {
    page,
    authChecked,
    authorized,
    setAuthorized,
    bootstrap,
    handleWsEvent,
    setWsConnected,
    showToast,
  } = useAppStore();

  // 1. Handle ?pair=<secret> from QR scan, then check auth status & bootstrap
  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      const url = new URL(window.location.href);
      const pairCode = url.searchParams.get('pair');
      if (pairCode) {
        try {
          const deviceName = /Android/i.test(navigator.userAgent)
            ? 'Android Phone'
            : /iPhone|iPad/i.test(navigator.userAgent)
              ? 'iOS Device'
              : 'Paired Browser';
          const paired = await api.pair({ pairCode, deviceName });
          setAuthToken(paired.token);
          url.searchParams.delete('pair');
          window.history.replaceState({}, '', url.pathname + url.search);
          showToast('Paired with PC successfully!');
        } catch {
          showToast('QR pairing link expired — enter 6-digit PIN');
        }
      }

      try {
        const status = await api.authStatus();
        if (cancelled) return;
        setAuthorized(status.authorized, status.isLocalhost);
        if (status.authorized) {
          await bootstrap();
        }
      } catch {
        if (!cancelled) setAuthorized(false, false);
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [bootstrap, setAuthorized, showToast]);

  // 2. Auto-reconnecting WebSocket for live step previews & GPU telemetry
  useEffect(() => {
    if (!authorized) return;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = getAuthToken();
      const qs = token ? `?token=${encodeURIComponent(token)}` : '';
      ws = new WebSocket(`${proto}//${window.location.host}/ws${qs}`);

      ws.onopen = () => setWsConnected(true);
      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data) as ServerWsEvent;
          handleWsEvent(parsed);
        } catch {
          // ignore malformed messages
        }
      };
      ws.onclose = () => {
        setWsConnected(false);
        if (!disposed) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [authorized, handleWsEvent, setWsConnected]);

  if (!authChecked) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#111214]">
        <div className="flex flex-col items-center gap-3">
          <img src="/icon.svg" alt="MatrixHub" className="h-12 w-12 animate-pulse rounded-2xl" />
          <span className="text-xs text-gray-400">Connecting to MatrixHub...</span>
        </div>
      </div>
    );
  }

  if (!authorized) {
    return <PairingGate />;
  }

  return (
    <AppShell>
      {page === 'home' && <HomePage />}
      {page === 'models' && <ModelsPage />}
      {page === 'studio' && <StudioPage />}
      {page === 'workflows' && <WorkflowsPage />}
      {page === 'gallery' && <GalleryPage />}
      {page === 'settings' && <SettingsPage />}
      <PairModal />
    </AppShell>
  );
};

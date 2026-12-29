import React from 'react';
import {
  Box,
  Cpu,
  Eye,
  EyeOff,
  Globe,
  Home,
  Images,
  Loader2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  Search,
  Settings,
  Sparkles,
  Workflow,
  X,
} from 'lucide-react';
import { useAppStore, type AppPage } from '../../store/useAppStore';
import { getT } from '../../i18n/translations';

interface NavItem {
  id: AppPage;
  labelKey: 'navHome' | 'navModels' | 'navStudio' | 'navWorkflows' | 'navGallery' | 'navSettings';
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', labelKey: 'navHome', icon: Home },
  { id: 'models', labelKey: 'navModels', icon: Box },
  { id: 'studio', labelKey: 'navStudio', icon: Sparkles },
  { id: 'workflows', labelKey: 'navWorkflows', icon: Workflow },
  { id: 'gallery', labelKey: 'navGallery', icon: Images },
  { id: 'settings', labelKey: 'navSettings', icon: Settings },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    page,
    setPage,
    sidebarExpanded,
    toggleSidebar,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    setPairModalOpen,
    setMobileStudioTab,
    globalSearch,
    setGlobalSearch,
    lang,
    setLang,
    privacyBlur,
    togglePrivacyBlur,
    systemStatus,
    jobs,
    wsConnected,
    toast,
  } = useAppStore();

  const t = getT(lang);
  const activeBackend = systemStatus?.activeBackend || 'mock';
  const activeHealth = systemStatus?.backends.find((b) => b.type === activeBackend);
  const gpu = systemStatus?.gpu;
  const vramPct =
    gpu && gpu.vramTotalMb > 0 ? Math.min(100, Math.round((gpu.vramUsedMb / gpu.vramTotalMb) * 100)) : 0;

  const isMobileFullStudio = page === 'studio';
  const runningJob = jobs.find((j) => j.status === 'running' || j.status === 'queued');

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#111214] text-[#F3F4F6]">
      {/* Sticky Glassmorphic Top Header (hidden on mobile when full-screen Studio overlay is active) */}
      <header
        className={`${
          isMobileFullStudio ? 'hidden md:flex' : 'flex'
        } h-14 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#141518]/85 px-3 backdrop-blur-xl md:px-4`}
      >
        {/* Left: Sidebar Toggle + Brand */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              if (window.innerWidth < 768) {
                setMobileDrawerOpen(!mobileDrawerOpen);
              } else {
                toggleSidebar();
              }
            }}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-gray-300 transition hover:bg-white/10 hover:text-white"
            aria-label="Toggle Menu"
          >
            <Menu className="h-5 w-5 md:hidden" />
            {sidebarExpanded ? (
              <PanelLeftClose className="hidden h-5 w-5 md:block" />
            ) : (
              <PanelLeftOpen className="hidden h-5 w-5 md:block" />
            )}
          </button>

          <button onClick={() => setPage('home')} className="flex items-center gap-2 text-left">
            <img src="/icon.svg" alt="MatrixHub" className="h-7 w-7 rounded-lg shadow-md" />
            <div className="leading-tight">
              <div className="flex items-center gap-1.5 text-sm font-bold tracking-tight text-white">
                MatrixHub
                <span className="hidden rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-th-orange sm:inline">
                  v1.0
                </span>
              </div>
              <div className="hidden text-[10px] text-gray-400 sm:block">{t.brandSub}</div>
            </div>
          </button>
        </div>

        {/* Center: Global Search Bar */}
        <div className="relative mx-2 hidden max-w-xl flex-1 md:block">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={globalSearch}
            onChange={(e) => {
              setGlobalSearch(e.target.value);
              if (page !== 'models' && page !== 'gallery' && e.target.value.trim().length > 0) {
                setPage('models');
              }
            }}
            placeholder={t.searchPlaceholder}
            className="h-9 w-full rounded-full border border-white/[0.08] bg-[#1D1E23]/90 pl-10 pr-8 text-xs text-gray-100 placeholder-gray-500 outline-none transition focus:border-white/25 focus:bg-[#22242A]"
          />
          {globalSearch && (
            <button
              onClick={() => setGlobalSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Right: GPU Pill, Privacy Blur, Create CTA, QR Pair, Language */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Backend + VRAM live status pill */}
          <button
            onClick={() => setPage('settings')}
            className="hidden items-center gap-2 rounded-full border border-white/[0.08] bg-[#1B1C20] px-3 py-1.5 text-xs transition hover:border-white/20 lg:flex"
            title="Active Stability Matrix Backend & GPU"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                activeBackend === 'mock'
                  ? 'bg-th-gold'
                  : activeHealth?.online
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
                    : 'bg-red-500'
              }`}
            />
            <span className="font-medium text-gray-200">
              {activeBackend === 'comfyui'
                ? 'ComfyUI'
                : activeBackend === 'forge'
                  ? 'Forge / A1111'
                  : t.backendDemo}
            </span>
            {gpu && gpu.vramTotalMb > 0 && (
              <span className="flex items-center gap-1 border-l border-white/10 pl-2 font-mono text-[11px] text-gray-400 tabular-nums">
                <Cpu className="h-3 w-3 text-th-teal" />
                {(gpu.vramUsedMb / 1024).toFixed(1)}/{(gpu.vramTotalMb / 1024).toFixed(0)}G ({vramPct}%)
              </span>
            )}
          </button>

          {/* One-Tap Privacy Blur Toggle (blur sensitive thumbnails in public) */}
          <button
            onClick={togglePrivacyBlur}
            className={`flex h-9 w-9 items-center justify-center rounded-full border transition ${
              privacyBlur
                ? 'border-th-accent/60 bg-th-accent/20 text-th-orange'
                : 'border-white/10 bg-[#1D1E23] text-gray-300 hover:bg-[#25272E] hover:text-white'
            }`}
            title={privacyBlur ? 'Privacy Blur ON (tap to reveal)' : 'Privacy Blur OFF (tap to blur thumbnails)'}
            aria-label="Toggle Privacy Blur"
          >
            {privacyBlur ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>

          {/* Desktop Create CTA (mobile uses center tab in bottom nav) */}
          <button
            onClick={() => setPage('studio')}
            className="hidden h-9 items-center gap-1.5 rounded-full bg-th-gradient px-3.5 text-xs font-semibold text-white shadow-[0_4px_18px_rgba(236,79,40,0.35)] transition hover:bg-th-gradient-hover active:scale-[0.98] md:flex"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t.create}</span>
          </button>

          {/* QR Phone Pairing */}
          <button
            onClick={() => setPairModalOpen(true)}
            className="flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-[#1D1E23] px-2.5 text-xs font-medium text-gray-200 transition hover:border-white/25 hover:bg-[#25272E] sm:px-3"
            title={t.pairPhone}
          >
            <QrCode className="h-4 w-4 text-th-teal" />
            <span className="hidden sm:inline">{t.pairPhone}</span>
          </button>

          {/* Language Toggle EN / 繁中 */}
          <button
            onClick={() => setLang(lang === 'en' ? 'zh-TW' : 'en')}
            className="flex h-9 items-center gap-1 rounded-full border border-white/10 bg-[#1D1E23] px-2.5 text-[11px] font-medium text-gray-300 hover:bg-[#25272E] hover:text-white"
            title="Switch Language"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{lang === 'en' ? '繁中' : 'EN'}</span>
          </button>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Collapsible Left Rail */}
        <aside
          className={`hidden shrink-0 flex-col border-r border-white/[0.08] bg-[#141518] transition-all duration-200 md:flex ${
            sidebarExpanded ? 'w-52' : 'w-[70px]'
          }`}
        >
          <nav className="flex flex-1 flex-col gap-1 p-2">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setPage(item.id)}
                  className={`group flex items-center rounded-xl transition ${
                    sidebarExpanded
                      ? 'gap-3 px-3 py-2.5 text-left text-xs font-medium'
                      : 'flex-col justify-center gap-1 px-1 py-2.5 text-[10px] font-medium'
                  } ${
                    active
                      ? 'bg-white/[0.1] text-white'
                      : 'text-gray-400 hover:bg-white/[0.05] hover:text-gray-100'
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 shrink-0 ${
                      active ? 'text-th-accent' : 'text-gray-400 group-hover:text-gray-200'
                    }`}
                  />
                  <span className="truncate">{t[item.labelKey]}</span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-white/[0.08] p-2.5 text-center">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] ${
                wsConnected ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${wsConnected ? 'bg-emerald-400' : 'bg-amber-400'}`}
              />
              {sidebarExpanded && <span>{wsConnected ? 'Live Sync' : 'Reconnecting'}</span>}
            </div>
          </div>
        </aside>

        {/* Mobile Slide-Out Navigation Drawer (quick search + Workflows + GPU stats) */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-40 flex md:hidden">
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <div className="relative z-10 flex w-68 flex-col border-r border-white/10 bg-[#16171B]/95 p-4 shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <img src="/icon.svg" alt="MatrixHub" className="h-7 w-7 rounded-lg" />
                  <span className="text-sm font-bold text-white">MatrixHub v1.0</span>
                </div>
                <button
                  onClick={() => setMobileDrawerOpen(false)}
                  className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="relative mt-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setPage('models');
                  }}
                  placeholder={t.searchPlaceholder}
                  className="h-10 w-full rounded-xl border border-white/10 bg-[#111214] pl-8 pr-3 text-xs text-white placeholder-gray-500 outline-none"
                />
              </div>

              <nav className="mt-4 flex flex-1 flex-col gap-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = page === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setPage(item.id)}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                        active
                          ? 'bg-white/10 text-white'
                          : 'text-gray-400 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <Icon className={`h-5 w-5 ${active ? 'text-th-accent' : ''}`} />
                      <span>{t[item.labelKey]}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="mt-auto rounded-xl border border-white/10 bg-[#111214] p-3 text-xs">
                <div className="flex items-center justify-between text-gray-400">
                  <span>Backend</span>
                  <span className="font-medium text-white uppercase">{activeBackend}</span>
                </div>
                {gpu && gpu.vramTotalMb > 0 && (
                  <div className="mt-1.5 flex items-center justify-between text-gray-400 tabular-nums">
                    <span>{t.vram}</span>
                    <span className="font-mono text-th-teal">
                      {(gpu.vramUsedMb / 1024).toFixed(1)} / {(gpu.vramTotalMb / 1024).toFixed(0)} GB
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Main Content Viewport (with bottom clearance for mobile floating nav) */}
        <main
          className={`min-w-0 flex-1 overflow-y-auto ${
            isMobileFullStudio ? '' : 'pb-20 md:pb-0'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Floating Cross-Page Live Generation Progress Pill (visible when generating outside Studio) */}
      {runningJob && page !== 'studio' && (
        <button
          onClick={() => {
            setMobileStudioTab('tasks');
            setPage('studio');
          }}
          className="fixed bottom-20 right-3 z-30 flex items-center gap-2.5 rounded-2xl border border-white/15 bg-[#1B1C22]/90 px-3 py-2 text-left shadow-2xl backdrop-blur-xl transition hover:border-th-accent/60 md:bottom-5 md:right-5"
        >
          {runningJob.previewDataUrl ? (
            <img
              src={runningJob.previewDataUrl}
              alt="Generating"
              className={`h-9 w-9 rounded-lg object-cover ${privacyBlur ? 'blur-sm' : ''}`}
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-th-accent/20 text-th-orange">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          )}
          <div className="min-w-[116px]">
            <div className="flex items-center justify-between text-[11px] font-semibold text-white">
              <span>Generating...</span>
              <span className="font-mono text-th-teal tabular-nums">
                {Math.round((runningJob.progress || 0) * 100)}%
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-th-gradient transition-all duration-200"
                style={{ width: `${Math.max(8, Math.round((runningJob.progress || 0) * 100))}%` }}
              />
            </div>
          </div>
        </button>
      )}

      {/* Mobile Glassmorphic Thumb-Zone Bottom Navigation Bar (hidden inside full-screen Studio) */}
      {!isMobileFullStudio && (
        <nav
          className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-white/[0.08] bg-[#141518]/90 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
          aria-label="Mobile Navigation"
        >
          {(
            [
              { id: 'home', label: t.navHome, icon: Home },
              { id: 'models', label: t.navModels, icon: Box },
              { id: 'studio', label: t.create, icon: Sparkles, primary: true },
              { id: 'gallery', label: t.navGallery, icon: Images },
              { id: 'settings', label: t.navSettings, icon: Settings },
            ] as Array<{
              id: AppPage;
              label: string;
              icon: React.ComponentType<{ className?: string }>;
              primary?: boolean;
            }>
          ).map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            if (item.primary) {
              return (
                <button
                  key={item.id}
                  onClick={() => setPage('studio')}
                  className="-mt-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-th-gradient text-white shadow-[0_6px_22px_rgba(236,79,40,0.45)] transition active:scale-95"
                  aria-label={item.label}
                >
                  <Icon className="h-5 w-5" />
                </button>
              );
            }
            return (
              <button
                key={item.id}
                onClick={() => setPage(item.id)}
                className={`flex min-w-[54px] flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition ${
                  active ? 'text-white' : 'text-gray-400 active:text-gray-200'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'text-th-accent' : ''}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Floating Toast Notification */}
      {toast && (
        <div className="pointer-events-none fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full border border-white/15 bg-[#22242A]/95 px-4 py-2 text-xs font-medium text-white shadow-2xl backdrop-blur-md md:bottom-6">
          {toast}
        </div>
      )}
    </div>
  );
};

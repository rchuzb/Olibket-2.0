import { useCallback, useEffect, useState } from 'react';
import type { AppViewId, TerritoryId } from './shared/types';
import { api, type StateEnvelope } from './lib/api';
import { LandingPage } from './components/LandingPage';
import { WorkspaceShell } from './components/WorkspaceShell';
import { HouseholdDashboard } from './components/HouseholdDashboard';
import { DispatcherDashboard } from './components/DispatcherDashboard';
import { DriverDashboard } from './components/DriverDashboard';
import { BusinessDashboard } from './components/BusinessDashboard';
import { AdminDashboard } from './components/AdminDashboard';
import { SimulatorPage } from './components/SimulatorPage';
import { ForecastPage } from './components/ForecastPage';
import { MahallaHeatmapPage } from './components/MahallaHeatmapPage';
import { EnvironmentalDashboard } from './components/EnvironmentalDashboard';
import { RegionalMonitoringPage } from './components/RegionalMonitoringPage';
import { ControlTowerPage } from './components/ControlTowerPage';
import { FleetMaintenancePage } from './components/FleetMaintenancePage';
import { WeighbridgePage } from './components/WeighbridgePage';
import { EnterprisePage } from './components/EnterprisePage';
import { TelegramMiniAppPage } from './components/TelegramMiniAppPage';
import { GovIntegrationPage } from './components/GovIntegrationPage';
import { CorporateRoiPage } from './components/CorporateRoiPage';
import { BusinessModelPage } from './components/BusinessModelPage';
import { PilotEvidencePage } from './components/PilotEvidencePage';
import { HackathonDemoPage } from './components/HackathonDemoPage';

const VALID_VIEWS: AppViewId[] = [
  'aholi',
  'haydovchi',
  'dispetcher',
  'biznes',
  'admin',
  'simulator',
  'forecast',
  'heatmap',
  'environment',
  'regional',
  'control-tower',
  'maintenance',
  'weighbridge',
  'enterprise',
  'telegram',
  'gov-integration',
  'roi-calculator',
  'business-model',
  'pilot-evidence',
  'hackathon-demo',
];

function readInitialView(): AppViewId | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'telegram') return 'telegram';
  const viewParam = (params.get('view') || params.get('role')) as AppViewId | null;
  if (viewParam && VALID_VIEWS.includes(viewParam)) return viewParam;
  if (params.get('autostart') === '1') return 'dispetcher';
  return null;
}

export default function App() {
  const [envelope, setEnvelope] = useState<StateEnvelope | null>(null);
  const [activeView, setActiveView] = useState<AppViewId | null>(() => readInitialView());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.getState();
      if (!data?.state) {
        throw new Error('Serverdan sessiya ma’lumotlari to‘liq kelmadi. Qayta urinib ko‘ring.');
      }
      setEnvelope(data);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Server bilan bog‘lanishda xatolik yuz berdi.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const handleSelectView = useCallback((view: AppViewId) => {
    setActiveView(view);
    setBanner(null);
    const url = new URL(window.location.href);
    url.searchParams.set('role', view);
    url.searchParams.delete('view');
    url.searchParams.delete('mode');
    window.history.replaceState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleGoHome = useCallback(() => {
    setActiveView(null);
    setBanner(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('role');
    url.searchParams.delete('view');
    url.searchParams.delete('mode');
    window.history.replaceState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleSync = useCallback((nextEnvelope: StateEnvelope, successText?: string) => {
    if (!nextEnvelope?.state) {
      setBanner({
        type: 'error',
        text: 'Server javobida sessiya holati topilmadi. Iltimos, sahifani yangilang.',
      });
      return;
    }
    setEnvelope(nextEnvelope);
    if (successText) {
      setBanner({ type: 'success', text: successText });
    }
  }, []);

  const handleError = useCallback((errorText: string) => {
    setBanner({ type: 'error', text: errorText });
  }, []);

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      const next = await api.resetSession();
      if (!next?.state) {
        throw new Error('Demo sessiyani tiklashda to‘liq javob olinmadi.');
      }
      setEnvelope(next);
      setBanner({
        type: 'success',
        text:
          next.state.territoryId === 'jizzax'
            ? 'Jizzax sintetik DEMO sessiyasi boshlang‘ich holatga (2 mahalla, 4 ko‘cha, 180 xonadon) tiklandi.'
            : 'Toshkent sintetik DEMO sessiyasi boshlang‘ich holatga (2 mahalla, 4 ko‘cha, 300 xonadon) tiklandi.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Demo bazani tiklashda xatolik.',
      });
    } finally {
      setResetting(false);
    }
  };

  const handleSwitchTerritory = async (territory: TerritoryId) => {
    if (envelope?.state?.territoryId === territory) return;
    setResetting(true);
    try {
      const next = await api.switchTerritory(territory);
      if (!next?.state) {
        throw new Error('Hudud ma’lumotlari to‘liq yuklanmadi.');
      }
      setEnvelope(next);
      setBanner({
        type: 'success',
        text:
          territory === 'jizzax'
            ? 'Jizzax shahri sintetik DEMO pilot ssenariysi yuklandi (hech qanday tasdiqlanmagan kelishuvsiz sinov bazasi).'
            : 'Toshkent (Chilonzor / Yunusobod) sintetik DEMO pilot ssenariysi yuklandi.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Hududni almashtirishda xatolik.',
      });
    } finally {
      setResetting(false);
    }
  };

  if (loading && !envelope) {
    return (
      <div className="min-h-screen bg-[#F7FAF8] flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white border border-[#DCE7E0] rounded-xl p-6 text-center space-y-2">
          <p className="font-display text-xl font-extrabold text-[#14532D]">OlibKet</p>
          <p className="text-sm text-[#42584C]">Demo sessiya va ma’lumotlar yuklanmoqda...</p>
        </div>
      </div>
    );
  }

  if (loadError || !envelope || !envelope.state) {
    return (
      <div className="min-h-screen bg-[#F7FAF8] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-xl p-6 text-center space-y-4">
          <h1 className="font-display text-xl font-bold text-[#0F1F17]">
            Ma’lumotlarni yuklab bo‘lmadi
          </h1>
          <p className="text-sm text-red-700">{loadError ?? 'Noma’lum xatolik'}</p>
          <button
            type="button"
            onClick={() => void loadState()}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
          >
            Qayta urinish
          </button>
        </div>
      </div>
    );
  }

  if (!activeView) {
    return (
      <LandingPage
        state={envelope.state}
        analytics={envelope.analytics}
        pendingObligationsCount={envelope.pendingObligationsCount}
        onSelectRole={handleSelectView}
      />
    );
  }

  return (
    <WorkspaceShell
      activeView={activeView}
      territoryId={envelope.state?.territoryId ?? 'toshkent'}
      onSwitchTerritory={handleSwitchTerritory}
      onSelectView={handleSelectView}
      onGoHome={handleGoHome}
      onResetDemo={handleResetDemo}
      resetting={resetting}
      bannerMessage={banner}
      onDismissBanner={() => setBanner(null)}
    >
      {activeView === 'aholi' && (
        <HouseholdDashboard
          state={envelope.state}
          onSync={handleSync}
          onError={handleError}
        />
      )}
      {activeView === 'dispetcher' && (
        <DispatcherDashboard
          state={envelope.state}
          aiStatus={envelope.aiStatus}
          onSync={handleSync}
          onError={handleError}
          onOpenView={handleSelectView}
        />
      )}
      {activeView === 'haydovchi' && (
        <DriverDashboard
          state={envelope.state}
          onSync={handleSync}
          onError={handleError}
        />
      )}
      {activeView === 'biznes' && (
        <BusinessDashboard
          state={envelope.state}
          onSync={handleSync}
          onError={handleError}
        />
      )}
      {activeView === 'admin' && (
        <AdminDashboard
          state={envelope.state}
          analytics={envelope.analytics}
          onSwitchTerritory={handleSwitchTerritory}
          onSync={handleSync}
          onError={handleError}
        />
      )}
      {activeView === 'control-tower' && (
        <ControlTowerPage
          state={envelope.state}
          onSync={handleSync}
          onError={handleError}
          onOpenView={handleSelectView}
        />
      )}
      {activeView === 'simulator' && <SimulatorPage state={envelope.state} />}
      {activeView === 'forecast' && (
        <ForecastPage
          state={envelope.state}
          onSync={handleSync}
          onError={handleError}
        />
      )}
      {activeView === 'heatmap' && <MahallaHeatmapPage state={envelope.state} />}
      {activeView === 'environment' && (
        <EnvironmentalDashboard
          state={envelope.state}
          onSync={handleSync}
          onError={handleError}
        />
      )}
      {activeView === 'regional' && (
        <RegionalMonitoringPage state={envelope.state} onError={handleError} />
      )}
      {activeView === 'maintenance' && (
        <FleetMaintenancePage
          state={envelope.state}
          onSync={handleSync}
          onError={handleError}
        />
      )}
      {activeView === 'weighbridge' && (
        <WeighbridgePage
          state={envelope.state}
          onSync={handleSync}
          onError={handleError}
        />
      )}
      {activeView === 'enterprise' && (
        <EnterprisePage
          state={envelope.state}
          onSync={handleSync}
          onError={handleError}
        />
      )}
      {activeView === 'telegram' && (
        <TelegramMiniAppPage
          state={envelope.state}
          onSync={handleSync}
          onError={handleError}
        />
      )}
      {activeView === 'gov-integration' && (
        <GovIntegrationPage
          state={envelope.state}
          onSync={handleSync}
          onError={handleError}
        />
      )}
      {activeView === 'roi-calculator' && <CorporateRoiPage state={envelope.state} />}
      {activeView === 'business-model' && <BusinessModelPage />}
      {activeView === 'pilot-evidence' && (
        <PilotEvidencePage
          state={envelope.state}
          analytics={envelope.analytics}
          onStateChange={(env) => handleSync(env)}
        />
      )}
      {activeView === 'hackathon-demo' && (
        <HackathonDemoPage
          state={envelope.state}
          onNavigate={handleSelectView}
          onStateChange={(env) => handleSync(env)}
        />
      )}
    </WorkspaceShell>
  );
}

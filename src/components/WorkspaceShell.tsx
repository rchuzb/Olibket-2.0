import { useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  Briefcase,
  Building2,
  Cpu,
  Globe2,
  Home,
  Landmark,
  LayoutGrid,
  Leaf,
  Map as MapIcon,
  MapPin,
  Menu,
  Radio,
  RotateCcw,
  Scale,
  ShieldCheck,
  Smartphone,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import type { AppViewId, RoleId, TerritoryId } from '../shared/types';
import { VIEW_LABELS } from '../lib/format';

interface WorkspaceShellProps {
  activeView: AppViewId;
  territoryId: TerritoryId;
  onSwitchTerritory: (territory: TerritoryId) => Promise<void>;
  onSelectView: (view: AppViewId) => void;
  onGoHome: () => void;
  onResetDemo: () => Promise<void>;
  resetting: boolean;
  bannerMessage: { type: 'success' | 'error'; text: string } | null;
  onDismissBanner: () => void;
  children: ReactNode;
}

const NAV_ROLES: Array<{ id: RoleId; label: string; desc: string; icon: typeof Home }> = [
  { id: 'aholi', label: 'Aholi', desc: 'Xonadon so‘rovlari', icon: Home },
  { id: 'dispetcher', label: 'AI dispetcher', desc: 'Kopilot va marshrutlar', icon: Cpu },
  { id: 'haydovchi', label: 'Haydovchi', desc: 'Reys va bort nazorati', icon: Truck },
  { id: 'biznes', label: 'Biznes', desc: 'YATT / MChJ shartnoma', icon: Building2 },
  { id: 'admin', label: 'Administrator', desc: 'Baza va analitika', icon: ShieldCheck },
];

const NAV_INTELLIGENCE: Array<{ id: AppViewId; label: string; desc: string; icon: typeof Home }> = [
  { id: 'control-tower', label: 'Boshqaruv minorasi', desc: 'Control Tower · VMQ 95/648', icon: Radio },
  { id: 'simulator', label: 'AI simulyator', desc: 'Samaradorlik taqqoslash', icon: BarChart3 },
  { id: 'forecast', label: 'To‘planish prognozi', desc: '24 / 48 / 72 soat', icon: Activity },
  { id: 'heatmap', label: 'Mahalla xaritasi', desc: 'Leaflet issiqlik xaritasi', icon: MapIcon },
  { id: 'environment', label: 'Ekologik ta’sir', desc: 'Yoqilg‘i va CO2 hisobi', icon: Leaf },
  { id: 'regional', label: 'Hududiy monitoring', desc: 'Davlat va SLA nazorati', icon: Globe2 },
];

const NAV_ENTERPRISE: Array<{ id: AppViewId; label: string; desc: string; icon: typeof Home }> = [
  { id: 'maintenance', label: 'Texnik xizmat', desc: 'Avtopark TO va ta’mir', icon: Wrench },
  { id: 'weighbridge', label: 'Poligon va tarozi', desc: 'Brutto / Tara / Netto', icon: Scale },
  { id: 'enterprise', label: 'Korxona (SaaS)', desc: 'Tashkilot va xodimlar', icon: Briefcase },
  { id: 'telegram', label: 'Telegram Mini App', desc: 'Mobil aholi interfeysi', icon: Smartphone },
  { id: 'gov-integration', label: 'Davlat integratsiyasi', desc: 'Toza Makon · Eksport', icon: Landmark },
];

export function WorkspaceShell({
  activeView,
  territoryId,
  onSwitchTerritory,
  onSelectView,
  onGoHome,
  onResetDemo,
  resetting,
  bannerMessage,
  onDismissBanner,
  children,
}: WorkspaceShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Clean, distraction-free citizen shell for Aholi (hides administrative sidebar/links while keeping quick demo role switcher)
  if (activeView === 'aholi') {
    return (
      <div className="min-h-screen bg-[#F7FAF8] text-[#0F1F17] flex flex-col">
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 backdrop-blur border-b border-[#DCE7E0] px-4 lg:px-8 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onGoHome}
            className="font-display text-xl font-extrabold tracking-tight text-[#14532D] cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] inline-flex items-center"
          >
            OlibKet
          </button>

          {/* Desktop Quick Role Switcher (Demo mode) */}
          <div className="hidden lg:flex items-center gap-1 p-1 bg-[#F2F7F4] rounded-xl border border-[#DCE7E0]">
            {NAV_ROLES.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectView(item.id)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-[#14532D] shadow-xs'
                      : 'text-[#42584C] hover:text-[#0F1F17]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Mobile Quick Role Switcher Trigger (only 5 roles, zero admin links) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden inline-flex items-center gap-2 px-3.5 min-h-[44px] text-sm font-semibold text-[#14532D] bg-[#ECFDF3] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-xl cursor-pointer whitespace-nowrap shrink-0"
          >
            <LayoutGrid className="w-4 h-4" aria-hidden="true" />
            <span>Rollar</span>
          </button>
        </header>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex justify-end">
            <div
              className="fixed inset-0 bg-black/40"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-xl z-10">
              <div className="h-14 px-4 flex items-center justify-between border-b border-[#DCE7E0]">
                <span className="font-display text-base font-bold text-[#14532D]">
                  Rolni almashtirish
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Yopish"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#374B40] hover:bg-[#F3F8F5] rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-3 space-y-2 flex-1 overflow-y-auto">
                {NAV_ROLES.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onSelectView(item.id);
                      }}
                      className={`w-full flex items-center gap-3 px-3.5 min-h-[52px] rounded-xl text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#ECFDF3] text-[#14532D] font-semibold'
                          : 'text-[#374B40] hover:bg-[#F3F8F5]'
                      }`}
                    >
                      <Icon
                        className={`w-5 h-5 shrink-0 ${active ? 'text-[#15803D]' : 'text-[#526B5D]'}`}
                        aria-hidden="true"
                      />
                      <span className="text-base">{item.label}</span>
                    </button>
                  );
                })}
                <div className="h-px bg-[#E7F0EA] my-2" />
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onGoHome();
                  }}
                  className="w-full flex items-center gap-3 px-3.5 min-h-[52px] rounded-xl text-base font-medium text-[#374B40] hover:bg-[#F3F8F5] cursor-pointer"
                >
                  <LayoutGrid className="w-5 h-5 text-[#526B5D]" aria-hidden="true" />
                  <span>Bosh sahifa</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {bannerMessage && (
          <div
            role="status"
            className={`px-4 lg:px-8 py-3.5 border-b text-base flex items-center justify-between gap-4 ${
              bannerMessage.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-[#ECFDF3] border-[#BBF7D0] text-[#14532D]'
            }`}
          >
            <span className="font-medium max-w-5xl mx-auto flex-1">{bannerMessage.text}</span>
            <button
              type="button"
              onClick={onDismissBanner}
              aria-label="Xabarni yopish"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-black/5 rounded-lg cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-8 max-w-5xl w-full mx-auto">
          {children}
        </main>
      </div>
    );
  }

  const renderNavSection = (
    title: string,
    items: Array<{ id: AppViewId; label: string; desc: string; icon: typeof Home }>,
    closeDrawer = false
  ) => (
    <div className="space-y-1">
      <p className="px-3 pt-2 pb-1 text-[11px] font-semibold text-[#526B5D]">{title}</p>
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeView === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onSelectView(item.id);
              if (closeDrawer) setMobileMenuOpen(false);
            }}
            aria-current={active ? 'page' : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
              active
                ? 'bg-[#ECFDF3] text-[#14532D] font-semibold'
                : 'text-[#374B40] hover:bg-[#F3F8F5]'
            }`}
          >
            <Icon
              className={`w-4 h-4 shrink-0 ${active ? 'text-[#15803D]' : 'text-[#526B5D]'}`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="text-sm leading-tight truncate">{item.label}</div>
              <div className="text-[11px] text-[#526B5D] font-normal truncate">{item.desc}</div>
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7FAF8] text-[#0F1F17] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-[#DCE7E0] sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center justify-between border-b border-[#DCE7E0]">
          <button
            type="button"
            onClick={onGoHome}
            className="font-display text-xl font-extrabold tracking-tight text-[#14532D] cursor-pointer whitespace-nowrap"
          >
            OlibKet
          </button>
          <button
            type="button"
            onClick={onGoHome}
            aria-label="Bosh sahifaga qaytish"
            className="text-xs font-medium text-[#42584C] hover:text-[#15803D] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Bosh sahifa</span>
          </button>
        </div>

        <nav aria-label="Rol va intellekt modullari" className="flex-1 p-3 space-y-3 overflow-y-auto">
          {renderNavSection('Rolni tezkor almashtirish', NAV_ROLES)}
          <div className="h-px bg-[#E7F0EA] mx-2" />
          {renderNavSection('AI intellekt va monitoring', NAV_INTELLIGENCE)}
          <div className="h-px bg-[#E7F0EA] mx-2" />
          {renderNavSection('Operatsion va korporativ', NAV_ENTERPRISE)}
        </nav>

        <div className="p-4 border-t border-[#DCE7E0] space-y-2.5">
          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold text-[#526B5D] uppercase tracking-wide flex items-center gap-1">
              <MapPin className="w-3 h-3 text-[#15803D]" aria-hidden="true" />
              <span>Sintetik DEMO hududi</span>
            </p>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2F7F4] rounded-lg border border-[#DCE7E0]">
              <button
                type="button"
                disabled={resetting}
                onClick={() => void onSwitchTerritory('toshkent')}
                className={`py-1 text-[11px] font-semibold rounded cursor-pointer ${
                  territoryId === 'toshkent'
                    ? 'bg-white text-[#14532D] shadow-xs'
                    : 'text-[#42584C] hover:text-[#0F1F17]'
                }`}
              >
                Toshkent
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={() => void onSwitchTerritory('jizzax')}
                className={`py-1 text-[11px] font-semibold rounded cursor-pointer ${
                  territoryId === 'jizzax'
                    ? 'bg-white text-[#14532D] shadow-xs'
                    : 'text-[#42584C] hover:text-[#0F1F17]'
                }`}
              >
                Jizzax pilot
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onResetDemo()}
            disabled={resetting}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#374B40] bg-[#F7FAF8] hover:bg-[#ECFDF3] border border-[#DCE7E0] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{resetting ? 'Yangilanmoqda...' : 'Demo bazani tiklash'}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-xl z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#DCE7E0]">
              <span className="font-display text-lg font-extrabold text-[#14532D]">OlibKet</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Menyuni yopish"
                className="p-2 text-[#374B40] hover:bg-[#F3F8F5] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 space-y-3 flex-1 overflow-y-auto">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onGoHome();
                }}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-[#374B40] hover:bg-[#F3F8F5] cursor-pointer"
              >
                <LayoutGrid className="w-4 h-4 text-[#526B5D]" />
                <span>Bosh sahifa</span>
              </button>
              <div className="h-px bg-[#DCE7E0]" />
              {renderNavSection('Rollar', NAV_ROLES, true)}
              <div className="h-px bg-[#DCE7E0]" />
              {renderNavSection('AI intellekt va monitoring', NAV_INTELLIGENCE, true)}
              <div className="h-px bg-[#DCE7E0]" />
              {renderNavSection('Operatsion va korporativ', NAV_ENTERPRISE, true)}
            </div>
            <div className="p-4 border-t border-[#DCE7E0] space-y-2">
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2F7F4] rounded-lg border border-[#DCE7E0]">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void onSwitchTerritory('toshkent');
                  }}
                  className={`py-1.5 text-xs font-semibold rounded cursor-pointer ${
                    territoryId === 'toshkent' ? 'bg-white text-[#14532D]' : 'text-[#42584C]'
                  }`}
                >
                  Toshkent
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void onSwitchTerritory('jizzax');
                  }}
                  className={`py-1.5 text-xs font-semibold rounded cursor-pointer ${
                    territoryId === 'jizzax' ? 'bg-white text-[#14532D]' : 'text-[#42584C]'
                  }`}
                >
                  Jizzax pilot
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void onResetDemo();
                }}
                disabled={resetting}
                className="w-full py-2.5 px-3 text-xs font-semibold text-[#374B40] border border-[#DCE7E0] rounded-lg cursor-pointer"
              >
                Demo bazani tiklash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-white/95 backdrop-blur border-b border-[#DCE7E0] px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Navigatsiyani ochish"
              className="lg:hidden p-2 -ml-1 text-[#374B40] hover:bg-[#F3F8F5] rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <button
                type="button"
                onClick={onGoHome}
                className="text-[#526B5D] hover:text-[#15803D] cursor-pointer whitespace-nowrap"
              >
                OlibKet
              </button>
              <span className="text-[#9AB0A3]" aria-hidden="true">/</span>
              <span className="font-display font-bold text-[#0F1F17] truncate">
                {VIEW_LABELS[activeView]}
              </span>
            </div>
          </div>

          {/* Quick Role Switcher Segmented Control (Desktop) */}
          <div className="hidden xl:flex items-center gap-1 p-1 bg-[#F2F7F4] rounded-lg border border-[#DCE7E0]">
            {NAV_ROLES.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectView(item.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-[#14532D] shadow-xs'
                      : 'text-[#42584C] hover:text-[#0F1F17]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </header>

        {bannerMessage && (
          <div
            role="status"
            className={`px-4 lg:px-8 py-3 border-b text-sm flex items-center justify-between gap-4 ${
              bannerMessage.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-[#ECFDF3] border-[#BBF7D0] text-[#14532D]'
            }`}
          >
            <span className="font-medium">{bannerMessage.text}</span>
            <button
              type="button"
              onClick={onDismissBanner}
              aria-label="Xabarni yopish"
              className="p-1 hover:bg-black/5 rounded cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="flex-1 p-4 lg:p-8 max-w-[1360px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { LockOpen, MapPin, RotateCcw, X } from 'lucide-react';
import { EMOTION_STYLES, NPC_ORDER, NPC_PROFILES } from '../data/npcs';
import type { NpcId, NpcRuntimeState } from '../types/simulation';

interface NpcSidebarProps {
  activeNpcId: NpcId;
  npcs: Record<NpcId, NpcRuntimeState>;
  mobileOpen: boolean;
  onSelectNpc: (id: NpcId) => void;
  onResetAll: () => void;
  onCloseMobile: () => void;
}

function NpcAvatar({
  src,
  name,
  accent,
}: {
  src: string;
  name: string;
  accent: 'cyan' | 'amber' | 'magenta';
}) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .split(' ')
    .filter((w) => !w.startsWith('"'))
    .slice(0, 2)
    .map((w) => w[0])
    .join('');

  const fallbackBg =
    accent === 'cyan'
      ? 'from-cyan-950 to-slate-900 text-cyan-300'
      : accent === 'amber'
        ? 'from-amber-950 to-slate-900 text-amber-300'
        : 'from-fuchsia-950 to-slate-900 text-fuchsia-300';

  if (failed) {
    return (
      <div
        className={`w-12 h-12 rounded-xl bg-gradient-to-br ${fallbackBg} border border-white/10 flex items-center justify-center font-display font-bold text-sm shrink-0`}
      >
        {initials}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-12 h-12 rounded-xl object-cover border border-white/15 shrink-0"
    />
  );
}

export function NpcSidebar({
  activeNpcId,
  npcs,
  mobileOpen,
  onSelectNpc,
  onResetAll,
  onCloseMobile,
}: NpcSidebarProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);

  const handleConfirmReset = () => {
    onResetAll();
    setConfirmingReset(false);
  };

  const sidebarContent = (
    <aside className="w-[284px] h-full bg-[#100D20] border-r border-slate-400/15 flex flex-col justify-between shrink-0">
      <div className="p-4 flex flex-col gap-4 overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-100">
              City Locations
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Select a district contact to interrogate
            </p>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav aria-label="NPC Locations" className="flex flex-col gap-2.5">
          {NPC_ORDER.map((id) => {
            const profile = NPC_PROFILES[id];
            const runtime = npcs[id];
            const isActive = id === activeNpcId;
            const emotionStyle = EMOTION_STYLES[runtime.emotion];

            const activeBorder =
              profile.accent === 'cyan'
                ? 'border-cyan-400/55 bg-[#1B1633]'
                : profile.accent === 'amber'
                  ? 'border-amber-400/55 bg-[#1D162E]'
                  : 'border-fuchsia-400/55 bg-[#1E1432]';

            const barColor =
              profile.accent === 'cyan'
                ? 'bg-cyan-400'
                : profile.accent === 'amber'
                  ? 'bg-amber-400'
                  : 'bg-fuchsia-400';

            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onSelectNpc(id);
                  onCloseMobile();
                }}
                className={`w-full text-left p-3.5 rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  isActive
                    ? activeBorder
                    : 'border-slate-400/15 bg-[#17132B]/70 hover:bg-[#1A1531] hover:border-slate-400/30'
                }`}
              >
                <div className="flex items-start gap-3">
                  <NpcAvatar
                    src={profile.portraitUrl}
                    name={profile.name}
                    accent={profile.accent}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-display text-sm font-semibold text-slate-100 truncate">
                        {profile.shortName}
                      </span>
                      {runtime.secretUnlocked && (
                        <LockOpen
                          className="w-3.5 h-3.5 text-amber-400 shrink-0"
                          aria-label="Secret unlocked"
                        />
                      )}
                    </div>
                    <p className="text-xs text-slate-300 truncate mt-0.5">
                      {profile.role}
                    </p>
                    <div className="flex items-center gap-1 text-xs text-slate-400 mt-1 truncate">
                      <MapPin className="w-3 h-3 shrink-0 text-slate-500" />
                      <span className="truncate">{profile.location}</span>
                    </div>
                  </div>
                </div>

                {/* Live Mood & Trust Summary */}
                <div className="mt-3 pt-2.5 border-t border-slate-400/10">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className={`font-medium ${emotionStyle.textClass}`}>
                      <span aria-hidden="true" className="mr-1">
                        {emotionStyle.symbol}
                      </span>
                      {runtime.emotion}
                    </span>
                    <span className="font-mono text-slate-300 tabular-nums">
                      Trust {runtime.trust}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-900/90 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${runtime.trust}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mt-2">
                    <span>
                      {runtime.memories.length}{' '}
                      {runtime.memories.length === 1 ? 'memory' : 'memories'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{profile.districtTag}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Reset All Memories Control */}
      <div className="p-4 border-t border-slate-400/15 bg-[#0E0B1D]">
        {!confirmingReset ? (
          <button
            type="button"
            onClick={() => setConfirmingReset(true)}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium text-slate-300 bg-[#17132B] border border-slate-400/20 hover:border-rose-400/50 hover:text-rose-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset All Memories</span>
          </button>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-slate-300 text-center">
              Clear all NPC memories, trust scores, and clues?
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="px-3 py-2 rounded-lg text-xs font-medium text-slate-300 bg-[#17132B] border border-slate-400/20 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="px-3 py-2 rounded-lg text-xs font-medium text-white bg-rose-600 hover:bg-rose-500 transition-colors"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div className="hidden lg:block h-full shrink-0">{sidebarContent}</div>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}

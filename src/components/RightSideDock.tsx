import {
  AlertTriangle,
  AudioWaveform,
  Brain,
  CheckCircle2,
  Compass,
  Eye,
  FileSearch,
  KeyRound,
  Loader2,
  Lock,
  LockOpen,
  MessageSquare,
  Radio,
  ShieldAlert,
  Target,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { DEFAULT_NPC_GOALS, EMOTION_STYLES, formatCityTime } from '../data/npcs';
import type {
  NpcBanterEvent,
  NpcId,
  NpcProfile,
  NpcRuntimeState,
  SharedClue,
  SideQuest,
  SpeechInputLang,
  SpeechLang,
  StreetRumor,
  WorldObservationEvent,
  WorldState,
} from '../types/simulation';
import { DialogueHub } from './DialogueHub';
import { LiveCommsPanel } from './LiveCommsPanel';

export type RightDockTab = 'chat' | 'live' | 'memory' | 'clues';

interface RightSideDockProps {
  open: boolean;
  activeTab: RightDockTab;
  profile: NpcProfile;
  runtime: NpcRuntimeState;
  world: WorldState;
  clues: SharedClue[];
  rumors: StreetRumor[];
  cityReputation: number;
  sideQuests: SideQuest[];
  banterLog: NpcBanterEvent[];
  observations: WorldObservationEvent[];
  isFetchingBanter: boolean;
  isSending: boolean;
  apiError: string | null;
  autoSpeak: boolean;
  speechLang: SpeechInputLang;
  isListening: boolean;
  interimTranscript: string;
  speechError: string | null;
  speakingMessageId: string | null;
  onTriggerBanter: () => void;
  onChangeTab: (tab: RightDockTab) => void;
  onClose: () => void;
  onSendMessage: (text: string) => void;
  onSendTranscriptToNpc: (text: string) => void;
  onLogLiveExchange: (
    npcId: NpcId,
    playerText: string | null,
    npcText: string | null
  ) => void;
  onRetryLast: () => void;
  onDismissError: () => void;
  onToggleAutoSpeak: () => void;
  onToggleSpeechLang: () => void;
  onToggleListening: () => void;
  onSpeakMessage: (messageId: string, text: string, lang?: SpeechLang) => void;
  onStopSpeaking: () => void;
}

export function RightSideDock({
  open,
  activeTab,
  profile,
  runtime,
  world,
  clues,
  rumors,
  cityReputation,
  sideQuests,
  banterLog,
  observations,
  isFetchingBanter,
  isSending,
  apiError,
  autoSpeak,
  speechLang,
  isListening,
  interimTranscript,
  speechError,
  speakingMessageId,
  onTriggerBanter,
  onChangeTab,
  onClose,
  onSendMessage,
  onSendTranscriptToNpc,
  onLogLiveExchange,
  onRetryLast,
  onDismissError,
  onToggleAutoSpeak,
  onToggleSpeechLang,
  onToggleListening,
  onSpeakMessage,
  onStopSpeaking,
}: RightSideDockProps) {
  if (!open) return null;

  const repPercent = Math.round(((cityReputation + 100) / 200) * 100);
  const repLabel =
    cityReputation >= 45
      ? 'Hack City Legend'
      : cityReputation >= 15
        ? 'Respected'
        : cityReputation <= -45
          ? 'Infamous'
          : cityReputation <= -15
            ? 'Notorious'
            : 'Neutral';
  const repColorClass =
    cityReputation >= 15
      ? 'text-emerald-300'
      : cityReputation <= -15
        ? 'text-rose-300'
        : 'text-slate-300';
  const activeGoalText = runtime.activeGoal || DEFAULT_NPC_GOALS[profile.id];

  const panelContent = (
    <aside className="w-[390px] max-w-[92vw] h-full bg-[#100D20] border-l border-slate-400/20 flex flex-col shrink-0 shadow-2xl">
      {/* Compact Dock Top Tabs + Close */}
      <div className="px-3 py-2.5 border-b border-slate-400/15 flex items-center justify-between gap-1.5 shrink-0 bg-[#0E0B1D]">
        <div className="flex-1 grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0B0917] border border-slate-400/15">
          <button
            type="button"
            onClick={() => onChangeTab('chat')}
            className={`flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              activeTab === 'chat'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>Chat</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('live')}
            className={`flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              activeTab === 'live'
                ? 'bg-fuchsia-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <AudioWaveform className="w-3.5 h-3.5 shrink-0" />
            <span>Live</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('memory')}
            className={`flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              activeTab === 'memory'
                ? 'bg-[#1F1A3B] text-cyan-200'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Brain className="w-3.5 h-3.5 shrink-0" />
            <span>{runtime.memories.length}</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('clues')}
            className={`flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              activeTab === 'clues'
                ? 'bg-[#1F1A3B] text-amber-200'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <FileSearch className="w-3.5 h-3.5 shrink-0" />
            <span>{clues.length}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Collapse panel"
          aria-label="Collapse right panel"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tab Content */}
      {activeTab === 'chat' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <DialogueHub
            profile={profile}
            runtime={runtime}
            clues={clues}
            isSending={isSending}
            apiError={apiError}
            autoSpeak={autoSpeak}
            speechLang={speechLang}
            isListening={isListening}
            interimTranscript={interimTranscript}
            speechError={speechError}
            speakingMessageId={speakingMessageId}
            onSendMessage={onSendMessage}
            onRetryLast={onRetryLast}
            onDismissError={onDismissError}
            onToggleAutoSpeak={onToggleAutoSpeak}
            onToggleSpeechLang={onToggleSpeechLang}
            onToggleListening={onToggleListening}
            onSpeakMessage={onSpeakMessage}
            onStopSpeaking={onStopSpeaking}
          />
        </div>
      ) : activeTab === 'live' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <LiveCommsPanel
            profile={profile}
            runtime={runtime}
            world={world}
            onSendTranscriptToNpc={onSendTranscriptToNpc}
            onLogLiveExchange={onLogLiveExchange}
          />
        </div>
      ) : activeTab === 'memory' ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* City-Wide Reputation */}
          <section className="rounded-xl bg-[#17132B] border border-slate-400/15 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-200">
                City-Wide Reputation
              </h3>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${repColorClass}`}
              >
                {cityReputation > 0 ? `+${cityReputation}` : cityReputation} ·{' '}
                {repLabel}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden relative">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  cityReputation >= 15
                    ? 'bg-gradient-to-r from-cyan-500 to-emerald-400'
                    : cityReputation <= -15
                      ? 'bg-gradient-to-r from-rose-600 to-amber-500'
                      : 'bg-gradient-to-r from-slate-500 to-cyan-400'
                }`}
                style={{ width: `${repPercent}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] font-mono text-slate-500">
              <span>-100 Infamous</span>
              <span>0 Neutral</span>
              <span>+100 Legend</span>
            </div>
          </section>

          {/* NPC Hidden Goal & Bluff / Contradiction State */}
          <section className="rounded-xl bg-[#17132B] border border-slate-400/15 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-fuchsia-400" />
                <span>{profile.shortName}&apos;s Active Agenda</span>
              </h3>
              {runtime.isBluffing && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                  <ShieldAlert className="w-3 h-3" />
                  Guarded / Bluffing
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {activeGoalText}
            </p>
            {(runtime.contradictionsCaught ?? 0) > 0 && (
              <div className="flex items-center gap-1.5 pt-1 text-[11px] text-rose-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Caught you in {runtime.contradictionsCaught} conflicting{' '}
                  {runtime.contradictionsCaught === 1 ? 'story' : 'stories'}.
                </span>
              </div>
            )}
          </section>

          {/* Active Memory List */}
          <section>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-semibold text-slate-200">
                What {profile.shortName} Remembers
              </h3>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {runtime.memories.length} stored
              </span>
            </div>

            {runtime.memories.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-400/20 bg-[#17132B]/40 p-4 text-xs text-slate-400 leading-relaxed">
                No facts extracted yet. Speak with {profile.shortName} in the
                Chat tab—new player details, motives, and cross-character leads
                will appear here live.
              </div>
            ) : (
              <ul className="space-y-2">
                {[...runtime.memories].reverse().map((item, idx) => {
                  const style = EMOTION_STYLES[item.emotionAtTime];
                  return (
                    <motion.li
                      key={item.id}
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18 }}
                      className={`rounded-xl p-3 border text-xs leading-relaxed ${
                        idx === 0
                          ? 'bg-cyan-500/10 border-cyan-400/35 text-slate-100'
                          : 'bg-[#17132B] border-slate-400/15 text-slate-200'
                      }`}
                    >
                      <p>{item.fact}</p>
                      <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-400 font-mono tabular-nums">
                        <span>{item.cityTime}</span>
                        <span aria-hidden="true">·</span>
                        <span className={style.textClass}>
                          {item.emotionAtTime}
                        </span>
                        {idx === 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-cyan-300 font-sans">
                              Latest
                            </span>
                          </>
                        )}
                      </div>
                    </motion.li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Dynamic Side-Quests */}
          <section className="pt-4 border-t border-slate-400/15">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-cyan-400" />
                <span>Dynamic Side-Quests</span>
              </h3>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {sideQuests.filter((q) => q.status === 'active').length} active
              </span>
            </div>
            {sideQuests.length === 0 ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                No errands offered yet. Offer to help any NPC or build trust to
                unlock live 3D city missions.
              </p>
            ) : (
              <ul className="space-y-2">
                {[...sideQuests].reverse().map((q) => (
                  <li
                    key={q.id}
                    className={`rounded-xl p-3 border text-xs space-y-1 ${
                      q.status === 'active'
                        ? 'bg-cyan-500/10 border-cyan-400/35 text-slate-100'
                        : 'bg-[#17132B]/70 border-emerald-400/25 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100">
                        {q.title}
                      </span>
                      <span
                        className={`text-[10px] font-mono inline-flex items-center gap-1 ${
                          q.status === 'completed'
                            ? 'text-emerald-300'
                            : 'text-cyan-300'
                        }`}
                      >
                        {q.status === 'completed' && (
                          <CheckCircle2 className="w-3 h-3" />
                        )}
                        {q.status === 'completed' ? 'Done' : 'Active'}
                      </span>
                    </div>
                    <p className="text-slate-300 leading-relaxed">
                      {q.objectiveText}
                    </p>
                    <div className="text-[10px] font-mono text-slate-400 pt-0.5">
                      {q.giverNpcName} → {q.targetLabel} · {q.rewardSummary}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* NPC-to-NPC Autonomous Comms Network */}
          <section className="pt-4 border-t border-slate-400/15">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-fuchsia-400" />
                <span>NPC-to-NPC Comms</span>
              </h3>
              <button
                type="button"
                disabled={isFetchingBanter}
                onClick={onTriggerBanter}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/40 text-[11px] font-medium text-fuchsia-200 transition-colors disabled:opacity-50"
              >
                {isFetchingBanter ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Radio className="w-3 h-3" />
                )}
                <span>Intercept</span>
              </button>
            </div>
            {banterLog.length === 0 ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                Tap Intercept to eavesdrop on live radio chatter between Vikram,
                Ananya, and Inspector Arjun as they talk behind your back.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {[...banterLog].reverse().slice(0, 4).map((b) => (
                  <li
                    key={b.id}
                    className="rounded-xl p-3 bg-[#17132B] border border-fuchsia-400/25 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono text-fuchsia-300">
                      <span>
                        {b.fromNpcName} ↔ {b.toNpcName}
                      </span>
                      <span className="text-slate-400">{b.cityTime}</span>
                    </div>
                    <p className="text-slate-200 leading-relaxed">
                      <span className="text-cyan-300 font-medium">
                        {b.fromNpcName}:
                      </span>{' '}
                      &ldquo;{b.lineA}&rdquo;
                    </p>
                    <p className="text-slate-300 leading-relaxed">
                      <span className="text-amber-300 font-medium">
                        {b.toNpcName}:
                      </span>{' '}
                      &ldquo;{b.lineB}&rdquo;
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 3D Street Sightings */}
          <section className="pt-4 border-t border-slate-400/15">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-amber-400" />
                <span>3D Street Sightings</span>
              </h3>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {observations.length} logged
              </span>
            </div>
            {observations.length === 0 ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                Drive fast past NPCs, arrive in a ride, or crash near landmarks
                — NPCs notice and bring it up in conversation.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {[...observations].reverse().slice(0, 5).map((obs) => (
                  <li
                    key={obs.id}
                    className="rounded-lg px-2.5 py-2 bg-[#17132B] border border-slate-400/15 text-[11px] text-slate-300 leading-snug"
                  >
                    <span>{obs.summary}</span>
                    <span className="ml-1.5 font-mono text-[10px] text-slate-500">
                      {obs.cityTime}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Guarded Secret Status */}
          <section className="pt-4 border-t border-slate-400/15">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                <span>Guarded Secret</span>
              </h3>
              <span
                className={`text-xs font-medium inline-flex items-center gap-1 ${
                  runtime.secretUnlocked ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {runtime.secretUnlocked ? (
                  <>
                    <LockOpen className="w-3 h-3" />
                    Revealed
                  </>
                ) : (
                  <>
                    <Lock className="w-3 h-3" />
                    Guarded
                  </>
                )}
              </span>
            </div>

            <div className="rounded-xl bg-[#17132B] border border-slate-400/15 p-3.5 space-y-1.5">
              <p className="text-xs font-medium text-slate-100">
                {profile.secretTitle}
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">
                {runtime.secretUnlocked
                  ? `${profile.shortName} disclosed this intel. Mention it to other contacts across Hack City to trigger dynamic reactions.`
                  : profile.secretHint}
              </p>
            </div>
          </section>

          {/* Street Rumor Network */}
          <section className="pt-4 border-t border-slate-400/15">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-200">
                Street Rumor Network
              </h3>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {rumors.length} circulating
              </span>
            </div>
            {rumors.length === 0 ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                No word on the streets yet. Impress or anger any NPC and word
                will spread to the other contacts across Hack City.
              </p>
            ) : (
              <ul className="space-y-2">
                {[...rumors].reverse().slice(0, 5).map((r) => (
                  <li
                    key={r.id}
                    className={`rounded-xl p-2.5 border text-xs leading-relaxed ${
                      r.sentiment === 'hostile'
                        ? 'bg-rose-500/10 border-rose-400/30 text-rose-100'
                        : 'bg-emerald-500/10 border-emerald-400/30 text-emerald-100'
                    }`}
                  >
                    <p>{r.summary}</p>
                    <div className="text-[10px] font-mono text-slate-400 mt-1">
                      Spread by {r.fromNpcName} · {r.cityTime}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Active World Context */}
          <section className="pt-4 border-t border-slate-400/15">
            <h3 className="text-xs font-semibold text-slate-200 mb-2.5">
              Live Prompt Context
            </h3>
            <dl className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">City Time</dt>
                <dd className="font-mono text-slate-200 tabular-nums">
                  {formatCityTime(world.clockMinutes)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Weather</dt>
                <dd className="text-slate-200">{world.weather}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Active Event</dt>
                <dd className="text-slate-200 text-right truncate max-w-[190px]">
                  {world.cityEvent}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Personality</dt>
                <dd className="text-slate-300 text-right">
                  {profile.traits.join(' · ')}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <FileSearch className="w-3.5 h-3.5 text-amber-400" />
                <span>Downtown Heist Investigation</span>
              </h3>
              <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                {Math.min(clues.length, 3)} / 3
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-fuchsia-400 transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.round((clues.length / 3) * 100))}%`,
                }}
              />
            </div>
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              Clues unlocked from Vikram, Ananya, and Inspector Arjun appear here.
              Share one NPC&apos;s intel with another to shift their trust.
            </p>
          </div>

          {clues.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-400/20 bg-[#17132B]/40 p-4 text-xs text-slate-400 leading-relaxed">
              No heist leads uncovered yet. Drive or walk to Ananya at Midnight
              Synth Café or earn Vikram&apos;s trust at Neon Docks Garage.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {clues.map((clue) => (
                <li
                  key={clue.id}
                  className="rounded-xl bg-[#17132B] border border-amber-400/30 p-3.5 space-y-1.5"
                >
                  <div className="text-xs font-semibold text-amber-200">
                    {clue.title}
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {clue.detail}
                  </p>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums pt-1">
                    Source: {clue.sourceNpcName} · {clue.cityTime}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </aside>
  );

  return (
    <>
      {/* Desktop docked compact right sidebar (leaves GTA world fully playable!) */}
      <div className="hidden md:block h-full shrink-0">{panelContent}</div>

      {/* Narrow mobile slide-over */}
      <div className="fixed inset-0 z-40 md:hidden flex justify-end">
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs"
          onClick={onClose}
          aria-hidden="true"
        />
        <div className="relative z-50 h-full">{panelContent}</div>
      </div>
    </>
  );
}

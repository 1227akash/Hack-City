import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HackCityWorld } from './components/HackCityWorld';
import { NpcSidebar } from './components/NpcSidebar';
import { RightSideDock, type RightDockTab } from './components/RightSideDock';
import { WorldContextBar } from './components/WorldContextBar';
import {
  DEFAULT_NPC_GOALS,
  NPC_ORDER,
  NPC_PROFILES,
  QUEST_LANDMARKS,
  createInitialSimulationState,
  formatCityTime,
} from './data/npcs';
import { computeDayNightTheme } from './game/dayNightTheme';
import { useSpeech } from './hooks/useSpeech';
import type {
  AutonomousBanterRequest,
  AutonomousBanterResponse,
  ChatMessage,
  CityEventOption,
  NpcBanterEvent,
  NpcChatRequest,
  NpcChatResponse,
  NpcId,
  NpcWorldAction,
  PlayerClaim,
  SideQuest,
  SimulationState,
  SpatialObservationType,
  SpeechInputLang,
  SpeechLang,
  StreetRumor,
  VoiceMemoryExtractResponse,
  WeatherOption,
  WorldEffectsState,
  WorldObservationEvent,
} from './types/simulation';

const STORAGE_KEY = 'hack_city_npc_sim_v1';
const AUTOSPEAK_STORAGE_KEY = 'hack_city_autospeak_v1';

const DEFAULT_WORLD_EFFECTS: WorldEffectsState = {
  bansheeTuned: false,
  espressoBoostUntil: 0,
  pier9StingActive: false,
  pier9Arrested: false,
};

function createFreshState(): SimulationState {
  const base = createInitialSimulationState();
  return {
    ...base,
    npcs: {
      marco: { ...base.npcs.marco, activeGoal: DEFAULT_NPC_GOALS.marco },
      elena: { ...base.npcs.elena, activeGoal: DEFAULT_NPC_GOALS.elena },
      marcus: { ...base.npcs.marcus, activeGoal: DEFAULT_NPC_GOALS.marcus },
    },
    rumors: [],
    worldEffects: { ...DEFAULT_WORLD_EFFECTS },
    playerClaims: [],
    observations: [],
    sideQuests: [],
    banterLog: [],
    cityReputation: 0,
  };
}

function loadPersistedState(): SimulationState {
  if (typeof window === 'undefined') {
    return createFreshState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createFreshState();
    }
    const parsed = JSON.parse(raw) as Partial<SimulationState>;
    if (
      !parsed ||
      !parsed.world ||
      !parsed.npcs ||
      !parsed.npcs.marco ||
      !parsed.npcs.elena ||
      !parsed.npcs.marcus
    ) {
      return createFreshState();
    }
    return {
      world: {
        clockMinutes:
          typeof parsed.world.clockMinutes === 'number'
            ? parsed.world.clockMinutes
            : 105,
        clockRunning:
          typeof parsed.world.clockRunning === 'boolean'
            ? parsed.world.clockRunning
            : true,
        weather: parsed.world.weather || 'Heavy Neon Rain',
        cityEvent: parsed.world.cityEvent || 'Downtown Bank Heist in Progress',
      },
      activeNpcId:
        parsed.activeNpcId && parsed.activeNpcId in NPC_PROFILES
          ? parsed.activeNpcId
          : 'marco',
      npcs: {
        marco: {
          ...parsed.npcs.marco,
          activeGoal: parsed.npcs.marco.activeGoal || DEFAULT_NPC_GOALS.marco,
        },
        elena: {
          ...parsed.npcs.elena,
          activeGoal: parsed.npcs.elena.activeGoal || DEFAULT_NPC_GOALS.elena,
        },
        marcus: {
          ...parsed.npcs.marcus,
          activeGoal: parsed.npcs.marcus.activeGoal || DEFAULT_NPC_GOALS.marcus,
        },
      },
      clues: Array.isArray(parsed.clues) ? parsed.clues : [],
      rumors: Array.isArray(parsed.rumors) ? parsed.rumors : [],
      worldEffects: {
        ...DEFAULT_WORLD_EFFECTS,
        ...(parsed.worldEffects ?? {}),
      },
      playerClaims: Array.isArray(parsed.playerClaims)
        ? parsed.playerClaims
        : [],
      observations: Array.isArray(parsed.observations)
        ? parsed.observations
        : [],
      sideQuests: Array.isArray(parsed.sideQuests) ? parsed.sideQuests : [],
      banterLog: Array.isArray(parsed.banterLog) ? parsed.banterLog : [],
      cityReputation:
        typeof parsed.cityReputation === 'number' ? parsed.cityReputation : 0,
    };
  } catch {
    return createFreshState();
  }
}

function loadAutoSpeakPref(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = window.localStorage.getItem(AUTOSPEAK_STORAGE_KEY);
    return saved === null ? true : saved === 'true';
  } catch {
    return true;
  }
}

export default function App() {
  const [sim, setSim] = useState<SimulationState>(loadPersistedState);
  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [dockTab, setDockTab] = useState<RightDockTab>('chat');
  const [teleportTarget, setTeleportTarget] = useState<{
    npcId: NpcId;
    nonce: number;
  } | null>(null);
  const [autoSpeak, setAutoSpeak] = useState<boolean>(loadAutoSpeakPref);
  const [speechLang, setSpeechLang] = useState<SpeechInputLang>('auto');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [lastFailedTurn, setLastFailedTurn] = useState<{
    npcId: NpcId;
    text: string;
  } | null>(null);
  const [playerVehicleName, setPlayerVehicleName] = useState<string | null>(null);
  const [npcSpeechBubbles, setNpcSpeechBubbles] = useState<
    Partial<Record<NpcId, { text: string; expiresAt: number }>>
  >({});
  const [worldToast, setWorldToast] = useState<string | null>(null);
  const [isFetchingBanter, setIsFetchingBanter] = useState<boolean>(false);

  const banterPairIndexRef = useRef<number>(0);

  const simRef = useRef(sim);
  simRef.current = sim;

  const vehicleRef = useRef<string | null>(playerVehicleName);
  vehicleRef.current = playerVehicleName;

  const autoSpeakRef = useRef(autoSpeak);
  autoSpeakRef.current = autoSpeak;

  const showToast = useCallback((text: string) => {
    setWorldToast(text);
    window.setTimeout(() => {
      setWorldToast((curr) => (curr === text ? null : curr));
    }, 5200);
  }, []);

  const triggerNpcBubble = useCallback((npcId: NpcId, text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setNpcSpeechBubbles((prev) => ({
      ...prev,
      [npcId]: {
        text: clean.length > 120 ? `${clean.slice(0, 117)}…` : clean,
        expiresAt: Date.now() + 8500,
      },
    }));
  }, []);

  const applyWorldAction = useCallback(
    (
      action: NpcWorldAction | undefined,
      prevEffects: WorldEffectsState
    ): { nextEffects: WorldEffectsState; toast: string | null } => {
      if (!action) return { nextEffects: prevEffects, toast: null };
      if (action === 'tune_banshee' && !prevEffects.bansheeTuned) {
        return {
          nextEffects: { ...prevEffects, bansheeTuned: true },
          toast:
            'Vikram tuned the ’86 Turbo Banshee — blazing cyan underglow & +35% speed!',
        };
      }
      if (action === 'espresso_boost') {
        return {
          nextEffects: {
            ...prevEffects,
            espressoBoostUntil: Date.now() + 90_000,
          },
          toast:
            'Ananya handed you a Midnight Espresso — +45% on-foot sprint speed for 90s!',
        };
      }
      if (
        action === 'pier9_sting' &&
        !prevEffects.pier9StingActive &&
        !prevEffects.pier9Arrested
      ) {
        return {
          nextEffects: { ...prevEffects, pier9StingActive: true },
          toast:
            'Inspector Arjun launched the Harbor Pier 9 Sting! Head to Pier 9 to bust the getaway boat.',
        };
      }
      return { nextEffects: prevEffects, toast: null };
    },
    []
  );

  // Persist simulation state to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sim));
    } catch {
      // Ignore quota errors
    }
  }, [sim]);

  useEffect(() => {
    try {
      window.localStorage.setItem(AUTOSPEAK_STORAGE_KEY, String(autoSpeak));
    } catch {
      // Ignore quota errors
    }
  }, [autoSpeak]);

  // Live world clock: advances +1 in-game minute every 15 real seconds
  useEffect(() => {
    if (!sim.world.clockRunning) return;
    const timer = window.setInterval(() => {
      setSim((prev) => ({
        ...prev,
        world: {
          ...prev.world,
          clockMinutes: (prev.world.clockMinutes + 1) % 1440,
        },
      }));
    }, 15000);
    return () => window.clearInterval(timer);
  }, [sim.world.clockRunning]);

  const onVoiceRef = useRef<(transcript: string) => void>(() => {});
  const handleVoiceTranscript = useCallback((transcript: string) => {
    onVoiceRef.current(transcript);
  }, []);
  const speech = useSpeech(handleVoiceTranscript, speechLang);

  const sendMessageToNpc = useCallback(
    async (
      rawText: string,
      options?: { isRetry?: boolean; targetNpcId?: NpcId }
    ) => {
      const text = rawText.trim();
      if (!text || isSending) return;

      const currentSim = simRef.current;
      const npcId = options?.targetNpcId ?? currentSim.activeNpcId;
      const npcState = currentSim.npcs[npcId];
      const profile = NPC_PROFILES[npcId];
      const cityTime = formatCityTime(currentSim.world.clockMinutes);

      setApiError(null);
      setLastFailedTurn(null);
      setIsSending(true);

      if (!options?.isRetry) {
        const playerMsg: ChatMessage = {
          id: `player-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          sender: 'player',
          text,
          cityTime,
          createdAt: Date.now(),
        };
        setSim((prev) => ({
          ...prev,
          npcs: {
            ...prev.npcs,
            [npcId]: {
              ...prev.npcs[npcId],
              messages: [...prev.npcs[npcId].messages, playerMsg],
            },
          },
        }));
      }

      const recentHistory = npcState.messages
        .filter(
          (m): m is ChatMessage & { sender: 'player' | 'npc' } =>
            m.sender === 'player' || m.sender === 'npc'
        )
        .slice(-10)
        .map((m) => ({ sender: m.sender, text: m.text }));

      const otherRumors = (currentSim.rumors ?? [])
        .filter((r) => r.fromNpcId !== npcId)
        .slice(-4)
        .map((r) => `From ${r.fromNpcName}: ${r.summary}`);

      const dayNightPhase = computeDayNightTheme(
        currentSim.world.clockMinutes,
        currentSim.world.weather
      ).phaseLabel;

      const playerClaimsAcrossCity = (currentSim.playerClaims ?? [])
        .filter((c) => c.toldToNpcId !== npcId)
        .slice(-6)
        .map((c) => ({
          toldToNpcName: c.toldToNpcName,
          claim: c.claim,
          cityTime: c.cityTime,
        }));

      const recentObservations = (currentSim.observations ?? [])
        .filter((o) => o.npcId === npcId || Date.now() - o.createdAt < 180_000)
        .slice(-5)
        .map((o) => `[${o.cityTime}] ${o.summary}`);

      const recentBanter = (currentSim.banterLog ?? [])
        .slice(-3)
        .map(
          (b) =>
            `${b.fromNpcName} to ${b.toNpcName} (${b.topic}): "${b.lineA}" / "${b.lineB}"`
        );

      const activeSideQuests = (currentSim.sideQuests ?? []).map((q) => ({
        giverNpcName: q.giverNpcName,
        title: q.title,
        status: q.status,
      }));

      const payload: NpcChatRequest = {
        npcId,
        playerMessage: text,
        world: {
          formattedTime: cityTime,
          weather: currentSim.world.weather,
          cityEvent: currentSim.world.cityEvent,
          dayNightPhase,
        },
        currentTrust: npcState.trust,
        currentEmotion: npcState.emotion,
        secretUnlocked: npcState.secretUnlocked,
        memories: npcState.memories.map((m) => m.fact),
        recentHistory,
        knownClues: currentSim.clues.map((c) => ({
          sourceNpcName: c.sourceNpcName,
          title: c.title,
          detail: c.detail,
        })),
        streetRumors: otherRumors,
        playerVehicleName: vehicleRef.current,
        worldEffects: currentSim.worldEffects ?? DEFAULT_WORLD_EFFECTS,
        activeGoal: npcState.activeGoal || DEFAULT_NPC_GOALS[npcId],
        cityReputation: currentSim.cityReputation ?? 0,
        playerClaimsAcrossCity,
        recentObservations,
        recentBanter,
        activeSideQuests,
      };

      try {
        const res = await fetch('/api/npc/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const data = (await res.json()) as NpcChatResponse & { error?: string };
        if (!res.ok) {
          throw new Error(
            data?.error || `Server returned status ${res.status}`
          );
        }

        const now = Date.now();
        const replyTime = formatCityTime(simRef.current.world.clockMinutes);
        const npcMsgId = `npc-${now}-${Math.random().toString(36).slice(2, 7)}`;

        triggerNpcBubble(npcId, data.reply);

        let toastMessage: string | null = null;
        setSim((prev) => {
          const target = prev.npcs[npcId];
          const nextTrust = Math.max(
            0,
            Math.min(100, target.trust + data.trustChange)
          );

          let addedMemoryText: string | null = null;
          const nextMemories = [...target.memories];
          if (data.newMemoryFact) {
            const normalized = data.newMemoryFact.toLowerCase().trim();
            const alreadyExists = target.memories.some(
              (m) => m.fact.toLowerCase().trim() === normalized
            );
            if (!alreadyExists) {
              addedMemoryText = data.newMemoryFact;
              nextMemories.push({
                id: `mem-${now}-${Math.random().toString(36).slice(2, 6)}`,
                fact: data.newMemoryFact,
                cityTime: replyTime,
                emotionAtTime: data.emotion,
                createdAt: now,
              });
            }
          }

          let unlockedClueTitle: string | null = null;
          const nextClues = [...prev.clues];
          if (data.discoveredClue) {
            const alreadyHasClue = prev.clues.some(
              (c) =>
                c.sourceNpcId === npcId ||
                c.title.toLowerCase() ===
                  data.discoveredClue!.title.toLowerCase()
            );
            if (!alreadyHasClue) {
              unlockedClueTitle = data.discoveredClue.title;
              nextClues.push({
                id: `clue-${now}-${Math.random().toString(36).slice(2, 6)}`,
                sourceNpcId: npcId,
                sourceNpcName: profile.shortName,
                title: data.discoveredClue.title,
                detail: data.discoveredClue.detail,
                cityTime: replyTime,
                discoveredAt: now,
              });
            }
          }

          const prevEffects = prev.worldEffects ?? DEFAULT_WORLD_EFFECTS;
          const { nextEffects, toast } = applyWorldAction(
            data.worldAction,
            prevEffects
          );
          if (toast) toastMessage = toast;

          const nextRumors: StreetRumor[] = [...(prev.rumors ?? [])];
          if (data.rumorSpread) {
            const norm = data.rumorSpread.toLowerCase().trim();
            if (!nextRumors.some((r) => r.summary.toLowerCase().trim() === norm)) {
              nextRumors.push({
                id: `rumor-${now}-${Math.random().toString(36).slice(2, 6)}`,
                fromNpcId: npcId,
                fromNpcName: profile.shortName,
                summary: data.rumorSpread,
                sentiment: data.trustChange < 0 ? 'hostile' : 'positive',
                cityTime: replyTime,
                createdAt: now,
              });
              if (!toastMessage) {
                toastMessage = `Street Rumor spread from ${profile.shortName}`;
              }
            }
          }

          const nextClaims: PlayerClaim[] = [...(prev.playerClaims ?? [])];
          if (data.playerClaimExtracted) {
            const normClaim = data.playerClaimExtracted.toLowerCase().trim();
            if (
              !nextClaims.some(
                (c) =>
                  c.toldToNpcId === npcId &&
                  c.claim.toLowerCase().trim() === normClaim
              )
            ) {
              nextClaims.push({
                id: `claim-${now}-${Math.random().toString(36).slice(2, 6)}`,
                toldToNpcId: npcId,
                toldToNpcName: profile.shortName,
                claim: data.playerClaimExtracted,
                cityTime: replyTime,
                createdAt: now,
              });
            }
          }

          let questOfferedTitle: string | null = null;
          const nextSideQuests: SideQuest[] = [...(prev.sideQuests ?? [])];
          if (
            data.sideQuestOffer &&
            data.sideQuestOffer.targetLandmark in QUEST_LANDMARKS
          ) {
            const offer = data.sideQuestOffer;
            const hasActiveFromGiver = nextSideQuests.some(
              (q) => q.status === 'active' && q.giverNpcId === npcId
            );
            const hasDuplicateTitle = nextSideQuests.some(
              (q) => q.title.toLowerCase() === offer.title.toLowerCase()
            );
            if (!hasActiveFromGiver && !hasDuplicateTitle) {
              const landmark = QUEST_LANDMARKS[offer.targetLandmark];
              questOfferedTitle = offer.title;
              nextSideQuests.push({
                id: `quest-${now}-${Math.random().toString(36).slice(2, 6)}`,
                giverNpcId: npcId,
                giverNpcName: profile.shortName,
                title: offer.title,
                objectiveText: offer.objectiveText,
                targetLandmark: offer.targetLandmark,
                rewardSummary: offer.rewardSummary,
                targetX: landmark.x,
                targetY: landmark.y,
                targetLabel: landmark.label,
                status: 'active',
                cityTime: replyTime,
                createdAt: now,
              });
              toastMessage = `New Quest from ${profile.shortName}: ${offer.title} (${landmark.label})`;
            }
          }

          if (data.contradictionDetected) {
            toastMessage = `${profile.shortName} caught a contradiction: ${data.contradictionDetected}`;
          }

          const nextReputation = Math.max(
            -100,
            Math.min(100, (prev.cityReputation ?? 0) + (data.reputationDelta ?? 0))
          );

          const npcReplyMsg: ChatMessage = {
            id: npcMsgId,
            sender: 'npc',
            text: data.reply,
            cityTime: replyTime,
            createdAt: now,
            lang: data.replyLang,
            emotion: data.emotion,
            trustDelta: data.trustChange,
            memoryAdded: addedMemoryText,
            clueUnlocked: unlockedClueTitle,
            contradictionCaught: data.contradictionDetected ?? null,
            questOffered: questOfferedTitle,
          };

          return {
            ...prev,
            clues: nextClues,
            rumors: nextRumors.slice(-12),
            worldEffects: nextEffects,
            playerClaims: nextClaims.slice(-18),
            sideQuests: nextSideQuests.slice(-10),
            cityReputation: nextReputation,
            npcs: {
              ...prev.npcs,
              [npcId]: {
                ...target,
                trust: nextTrust,
                emotion: data.emotion,
                memories: nextMemories,
                secretUnlocked: target.secretUnlocked || data.secretRevealed,
                lastTrustDelta: data.trustChange,
                activeGoal:
                  data.updatedGoal ||
                  target.activeGoal ||
                  DEFAULT_NPC_GOALS[npcId],
                isBluffing: Boolean(data.isBluffing),
                contradictionsCaught:
                  (target.contradictionsCaught ?? 0) +
                  (data.contradictionDetected ? 1 : 0),
                messages: [...target.messages, npcReplyMsg],
              },
            },
          };
        });

        if (toastMessage) {
          showToast(toastMessage);
        }

        if (autoSpeakRef.current) {
          speech.speak(data.reply, profile.voice, npcMsgId, data.replyLang);
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to connect to Gemini NPC engine.';
        setApiError(message);
        setLastFailedTurn({ npcId, text });
      } finally {
        setIsSending(false);
      }
    },
    [applyWorldAction, isSending, showToast, speech, triggerNpcBubble]
  );

  onVoiceRef.current = (transcript: string) => {
    void sendMessageToNpc(transcript);
  };

  const activeProfile = NPC_PROFILES[sim.activeNpcId];
  const activeRuntime = sim.npcs[sim.activeNpcId];

  const totalMemories = useMemo(
    () =>
      NPC_ORDER.reduce((sum, id) => sum + sim.npcs[id].memories.length, 0),
    [sim.npcs]
  );

  const appendWorldSystemNote = useCallback((note: string) => {
    setSim((prev) => {
      const npcId = prev.activeNpcId;
      const cityTime = formatCityTime(prev.world.clockMinutes);
      const sysMsg: ChatMessage = {
        id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender: 'system',
        text: note,
        cityTime,
        createdAt: Date.now(),
      };
      return {
        ...prev,
        npcs: {
          ...prev.npcs,
          [npcId]: {
            ...prev.npcs[npcId],
            messages: [...prev.npcs[npcId].messages, sysMsg],
          },
        },
      };
    });
  }, []);

  const handleChangeWeather = (weather: WeatherOption) => {
    if (weather === sim.world.weather) return;
    setSim((prev) => ({
      ...prev,
      world: { ...prev.world, weather },
    }));
    appendWorldSystemNote(`Weather shifted to ${weather}`);
  };

  const handleChangeCityEvent = (cityEvent: CityEventOption) => {
    if (cityEvent === sim.world.cityEvent) return;
    setSim((prev) => ({
      ...prev,
      world: { ...prev.world, cityEvent },
    }));
    appendWorldSystemNote(`City event updated: ${cityEvent}`);
  };

  const handleToggleClock = () => {
    setSim((prev) => ({
      ...prev,
      world: { ...prev.world, clockRunning: !prev.world.clockRunning },
    }));
  };

  const handleStepClock = () => {
    setSim((prev) => ({
      ...prev,
      world: {
        ...prev.world,
        clockMinutes: (prev.world.clockMinutes + 15) % 1440,
      },
    }));
  };

  const handleSetClockMinutes = useCallback((minutes: number) => {
    const normalized = ((Math.round(minutes) % 1440) + 1440) % 1440;
    setSim((prev) => ({
      ...prev,
      world: {
        ...prev.world,
        clockMinutes: normalized,
      },
    }));
  }, []);

  const handleSelectNpc = (id: NpcId) => {
    speech.stopSpeaking();
    setApiError(null);
    setLastFailedTurn(null);
    setSim((prev) => ({ ...prev, activeNpcId: id }));
    setTeleportTarget({ npcId: id, nonce: Date.now() });
    setDockOpen(true);
  };

  const handleFocusNpcInWorld = useCallback((id: NpcId) => {
    setSim((prev) =>
      prev.activeNpcId === id ? prev : { ...prev, activeNpcId: id }
    );
  }, []);

  const handleTalkToNpcFromWorld = useCallback((id: NpcId) => {
    setSim((prev) => ({ ...prev, activeNpcId: id }));
    setDockTab('chat');
    setDockOpen(true);
  }, []);

  const handleSelectDockTabFromBar = (tab: RightDockTab) => {
    if (dockOpen && dockTab === tab) {
      setDockOpen(false);
    } else {
      setDockTab(tab);
      setDockOpen(true);
    }
  };

  const handleResetAll = () => {
    speech.stopSpeaking();
    setApiError(null);
    setLastFailedTurn(null);
    setNpcSpeechBubbles({});
    setWorldToast(null);
    const fresh = createFreshState();
    setSim(fresh);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // Ignore storage errors
    }
  };

  const handleRetryLast = () => {
    if (!lastFailedTurn) return;
    void sendMessageToNpc(lastFailedTurn.text, {
      isRetry: true,
      targetNpcId: lastFailedTurn.npcId,
    });
  };

  const handleSendTranscriptToNpc = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      setDockTab('chat');
      setDockOpen(true);
      void sendMessageToNpc(clean);
    },
    [sendMessageToNpc]
  );

  const handleCompletePier9Sting = useCallback(() => {
    const now = Date.now();
    setSim((prev) => {
      const prevEffects = prev.worldEffects ?? DEFAULT_WORLD_EFFECTS;
      if (prevEffects.pier9Arrested) return prev;
      const cityTime = formatCityTime(prev.world.clockMinutes);
      return {
        ...prev,
        world: {
          ...prev.world,
          cityEvent: 'Quiet Night',
        },
        worldEffects: {
          ...prevEffects,
          pier9StingActive: false,
          pier9Arrested: true,
        },
        npcs: {
          ...prev.npcs,
          marcus: {
            ...prev.npcs.marcus,
            trust: Math.min(100, prev.npcs.marcus.trust + 15),
            emotion: 'Friendly',
            memories: [
              ...prev.npcs.marcus.memories,
              {
                id: `mem-pier9-${now}`,
                fact: 'Player intercepted the getaway boat at Harbor Pier 9 and helped arrest the heist crew.',
                cityTime,
                emotionAtTime: 'Friendly',
                createdAt: now,
              },
            ],
          },
        },
      };
    });
    showToast(
      'CASE CLOSED! VCPD busted the Downtown Bank Heist crew at Harbor Pier 9!'
    );
  }, [showToast]);

  const handleLogLiveExchange = useCallback(
    (npcId: NpcId, playerText: string | null, npcText: string | null) => {
      if (!playerText && !npcText) return;
      const now = Date.now();
      if (npcText) {
        triggerNpcBubble(npcId, npcText);
      }

      setSim((prev) => {
        const cityTime = formatCityTime(prev.world.clockMinutes);
        const added: ChatMessage[] = [];
        if (playerText) {
          added.push({
            id: `live-p-${now}-${Math.random().toString(36).slice(2, 6)}`,
            sender: 'player',
            text: playerText,
            cityTime,
            createdAt: now,
          });
        }
        if (npcText) {
          added.push({
            id: `live-n-${now}-${Math.random().toString(36).slice(2, 6)}`,
            sender: 'npc',
            text: npcText,
            cityTime,
            createdAt: now + 1,
            lang: /[\u0900-\u097F]/.test(npcText) ? 'hi-IN' : 'en-US',
          });
        }
        return {
          ...prev,
          npcs: {
            ...prev.npcs,
            [npcId]: {
              ...prev.npcs[npcId],
              messages: [...prev.npcs[npcId].messages, ...added],
            },
          },
        };
      });

      // Extract trust, emotion, memories, clues, rumors & world actions from the Live Voice turn
      const snap = simRef.current;
      const targetNpc = snap.npcs[npcId];
      const profile = NPC_PROFILES[npcId];
      void fetch('/api/npc/extract-voice-memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          npcId,
          playerText: playerText || '',
          npcText: npcText || '',
          world: {
            formattedTime: formatCityTime(snap.world.clockMinutes),
            weather: snap.world.weather,
            cityEvent: snap.world.cityEvent,
          },
          currentTrust: targetNpc.trust,
          currentEmotion: targetNpc.emotion,
          secretUnlocked: targetNpc.secretUnlocked,
          memories: targetNpc.memories.map((m) => m.fact),
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((extracted: VoiceMemoryExtractResponse | null) => {
          if (!extracted) return;
          const ts = Date.now();
          let toastMsg: string | null = null;

          setSim((prev) => {
            const target = prev.npcs[npcId];
            const replyTime = formatCityTime(prev.world.clockMinutes);
            const nextTrust = Math.max(
              0,
              Math.min(100, target.trust + extracted.trustChange)
            );
            const nextMemories = [...target.memories];
            if (extracted.newMemoryFact) {
              const norm = extracted.newMemoryFact.toLowerCase().trim();
              if (!nextMemories.some((m) => m.fact.toLowerCase().trim() === norm)) {
                nextMemories.push({
                  id: `vmem-${ts}-${Math.random().toString(36).slice(2, 6)}`,
                  fact: extracted.newMemoryFact,
                  cityTime: replyTime,
                  emotionAtTime: extracted.emotion,
                  createdAt: ts,
                });
              }
            }

            const nextClues = [...prev.clues];
            if (extracted.discoveredClue) {
              const exists = nextClues.some(
                (c) =>
                  c.sourceNpcId === npcId ||
                  c.title.toLowerCase() ===
                    extracted.discoveredClue!.title.toLowerCase()
              );
              if (!exists) {
                nextClues.push({
                  id: `vclue-${ts}-${Math.random().toString(36).slice(2, 6)}`,
                  sourceNpcId: npcId,
                  sourceNpcName: profile.shortName,
                  title: extracted.discoveredClue.title,
                  detail: extracted.discoveredClue.detail,
                  cityTime: replyTime,
                  discoveredAt: ts,
                });
              }
            }

            const prevEffects = prev.worldEffects ?? DEFAULT_WORLD_EFFECTS;
            const { nextEffects, toast } = applyWorldAction(
              extracted.worldAction,
              prevEffects
            );
            if (toast) toastMsg = toast;

            const nextRumors: StreetRumor[] = [...(prev.rumors ?? [])];
            if (extracted.rumorSpread) {
              const norm = extracted.rumorSpread.toLowerCase().trim();
              if (!nextRumors.some((r) => r.summary.toLowerCase().trim() === norm)) {
                nextRumors.push({
                  id: `vrumor-${ts}-${Math.random().toString(36).slice(2, 6)}`,
                  fromNpcId: npcId,
                  fromNpcName: profile.shortName,
                  summary: extracted.rumorSpread,
                  sentiment: extracted.trustChange < 0 ? 'hostile' : 'positive',
                  cityTime: replyTime,
                  createdAt: ts,
                });
              }
            }

            return {
              ...prev,
              clues: nextClues,
              rumors: nextRumors.slice(-12),
              worldEffects: nextEffects,
              npcs: {
                ...prev.npcs,
                [npcId]: {
                  ...target,
                  trust: nextTrust,
                  emotion: extracted.emotion,
                  memories: nextMemories,
                  secretUnlocked:
                    target.secretUnlocked || extracted.secretRevealed,
                  lastTrustDelta: extracted.trustChange,
                },
              },
            };
          });

          if (toastMsg) {
            showToast(toastMsg);
          }
        })
        .catch(() => {
          // Non-blocking background sync
        });
    },
    [applyWorldAction, showToast, triggerNpcBubble]
  );

  const handleSpatialObservation = useCallback(
    (obs: {
      type: SpatialObservationType;
      npcId: NpcId;
      summary: string;
    }) => {
      const now = Date.now();
      const repDelta =
        obs.type === 'crash' ? -4 : obs.type === 'speeding' ? -2 : 0;

      setSim((prev) => {
        const cityTime = formatCityTime(prev.world.clockMinutes);
        const event: WorldObservationEvent = {
          id: `obs-${now}-${Math.random().toString(36).slice(2, 6)}`,
          type: obs.type,
          npcId: obs.npcId,
          summary: obs.summary,
          cityTime,
          createdAt: now,
        };
        const target = prev.npcs[obs.npcId];
        const nextTrust =
          obs.type === 'crash' ? Math.max(0, target.trust - 3) : target.trust;
        const nextEmotion =
          obs.type === 'crash' ? 'Angry' : target.emotion;

        return {
          ...prev,
          observations: [...(prev.observations ?? []), event].slice(-12),
          cityReputation: Math.max(
            -100,
            Math.min(100, (prev.cityReputation ?? 0) + repDelta)
          ),
          npcs: {
            ...prev.npcs,
            [obs.npcId]: {
              ...target,
              trust: nextTrust,
              emotion: nextEmotion,
            },
          },
        };
      });

      if (obs.type === 'crash' || obs.type === 'speeding') {
        const npcName = NPC_PROFILES[obs.npcId].shortName;
        showToast(
          obs.type === 'crash'
            ? `${npcName} saw your wreck nearby! (-3 trust, -4 rep)`
            : `${npcName} clocked you speeding past! (-2 rep)`
        );
      }
    },
    [showToast]
  );

  const handleCompleteSideQuest = useCallback(
    (questId: string) => {
      const current = simRef.current;
      const quest = (current.sideQuests ?? []).find(
        (q) => q.id === questId && q.status === 'active'
      );
      if (!quest) return;

      const now = Date.now();
      setSim((prev) => {
        const cityTime = formatCityTime(prev.world.clockMinutes);
        const target = prev.npcs[quest.giverNpcId];
        return {
          ...prev,
          cityReputation: Math.max(
            -100,
            Math.min(100, (prev.cityReputation ?? 0) + 12)
          ),
          sideQuests: (prev.sideQuests ?? []).map((q) =>
            q.id === questId ? { ...q, status: 'completed' } : q
          ),
          npcs: {
            ...prev.npcs,
            [quest.giverNpcId]: {
              ...target,
              trust: Math.min(100, target.trust + 12),
              emotion: 'Friendly',
              lastTrustDelta: 12,
              memories: [
                ...target.memories,
                {
                  id: `mem-quest-${now}`,
                  fact: `Player completed errand "${quest.title}" at ${quest.targetLabel}.`,
                  cityTime,
                  emotionAtTime: 'Friendly',
                  createdAt: now,
                },
              ],
            },
          },
        };
      });

      triggerNpcBubble(
        quest.giverNpcId,
        `Solid work on "${quest.title}" — word will get around Hack City!`
      );
      showToast(
        `Quest Complete: ${quest.title}! (+12 ${quest.giverNpcName} Trust, +12 City Rep)`
      );
    },
    [showToast, triggerNpcBubble]
  );

  const handleTriggerAutonomousBanter = useCallback(async () => {
    if (isFetchingBanter) return;
    const pairs: Array<[NpcId, NpcId]> = [
      ['marco', 'elena'],
      ['elena', 'marcus'],
      ['marco', 'marcus'],
    ];
    const [fromNpcId, toNpcId] =
      pairs[banterPairIndexRef.current % pairs.length];
    banterPairIndexRef.current += 1;

    setIsFetchingBanter(true);
    try {
      const snap = simRef.current;
      const cityTime = formatCityTime(snap.world.clockMinutes);
      const dayNightPhase = computeDayNightTheme(
        snap.world.clockMinutes,
        snap.world.weather
      ).phaseLabel;

      const payload: AutonomousBanterRequest = {
        fromNpcId,
        toNpcId,
        world: {
          formattedTime: cityTime,
          weather: snap.world.weather,
          cityEvent: snap.world.cityEvent,
          dayNightPhase,
        },
        cityReputation: snap.cityReputation ?? 0,
        fromTrust: snap.npcs[fromNpcId].trust,
        toTrust: snap.npcs[toNpcId].trust,
        recentRumors: (snap.rumors ?? [])
          .slice(-4)
          .map((r) => `${r.fromNpcName}: ${r.summary}`),
        recentObservations: (snap.observations ?? [])
          .slice(-4)
          .map((o) => o.summary),
        knownClues: snap.clues.map((c) => `${c.title} (${c.sourceNpcName})`),
      };

      const res = await fetch('/api/npc/autonomous-banter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as AutonomousBanterResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data?.error || `Banter error (${res.status})`);
      }

      const now = Date.now();
      const fromName = NPC_PROFILES[fromNpcId].shortName;
      const toName = NPC_PROFILES[toNpcId].shortName;
      const entry: NpcBanterEvent = {
        id: `banter-${now}-${Math.random().toString(36).slice(2, 6)}`,
        fromNpcId,
        fromNpcName: fromName,
        toNpcId,
        toNpcName: toName,
        topic: data.topic,
        lineA: data.lineA,
        lineB: data.lineB,
        cityTime,
        createdAt: now,
      };

      setSim((prev) => ({
        ...prev,
        banterLog: [...(prev.banterLog ?? []), entry].slice(-10),
      }));

      triggerNpcBubble(fromNpcId, data.lineA);
      window.setTimeout(() => {
        triggerNpcBubble(toNpcId, data.lineB);
      }, 2400);

      showToast(`Intercepted Comms: ${fromName} ↔ ${toName} (${data.topic})`);
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Unable to intercept NPC comms right now.'
      );
    } finally {
      setIsFetchingBanter(false);
    }
  }, [isFetchingBanter, showToast, triggerNpcBubble]);

  const worldEffects = sim.worldEffects ?? DEFAULT_WORLD_EFFECTS;
  const streetRumors = sim.rumors ?? [];
  const sideQuests = sim.sideQuests ?? [];
  const banterLog = sim.banterLog ?? [];
  const observations = sim.observations ?? [];
  const cityReputation = sim.cityReputation ?? 0;
  const activeQuest = useMemo(
    () => sideQuests.find((q) => q.status === 'active') ?? null,
    [sideQuests]
  );

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0B0917] text-slate-100">
      <WorldContextBar
        world={sim.world}
        dockOpen={dockOpen}
        dockTab={dockTab}
        totalMemories={totalMemories}
        totalClues={sim.clues.length}
        onSelectDockTab={handleSelectDockTabFromBar}
        onToggleClock={handleToggleClock}
        onStepClock={handleStepClock}
        onChangeWeather={handleChangeWeather}
        onChangeCityEvent={handleChangeCityEvent}
        onToggleMobileSidebar={() => setMobileSidebarOpen((prev) => !prev)}
      />

      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {worldToast && (
          <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-xl bg-[#100D20]/95 border border-amber-400/60 text-xs font-semibold text-amber-100 shadow-2xl max-w-[90%] text-center">
            {worldToast}
          </div>
        )}

        <NpcSidebar
          activeNpcId={sim.activeNpcId}
          npcs={sim.npcs}
          mobileOpen={mobileSidebarOpen}
          onSelectNpc={handleSelectNpc}
          onResetAll={handleResetAll}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        <HackCityWorld
          world={sim.world}
          activeNpcId={sim.activeNpcId}
          npcs={sim.npcs}
          worldEffects={worldEffects}
          npcSpeechBubbles={npcSpeechBubbles}
          activeQuest={activeQuest}
          teleportTarget={teleportTarget}
          onTalkToNpc={handleTalkToNpcFromWorld}
          onFocusNpc={handleFocusNpcInWorld}
          onVehicleChange={setPlayerVehicleName}
          onCompletePier9Sting={handleCompletePier9Sting}
          onCompleteSideQuest={handleCompleteSideQuest}
          onSpatialObservation={handleSpatialObservation}
          onSetClockMinutes={handleSetClockMinutes}
        />

        <RightSideDock
          open={dockOpen}
          activeTab={dockTab}
          profile={activeProfile}
          runtime={activeRuntime}
          world={sim.world}
          clues={sim.clues}
          rumors={streetRumors}
          cityReputation={cityReputation}
          sideQuests={sideQuests}
          banterLog={banterLog}
          observations={observations}
          isFetchingBanter={isFetchingBanter}
          isSending={isSending}
          apiError={apiError}
          autoSpeak={autoSpeak}
          speechLang={speechLang}
          isListening={speech.isListening}
          interimTranscript={speech.interimTranscript}
          speechError={speech.speechError}
          speakingMessageId={speech.speakingMessageId}
          onTriggerBanter={() => void handleTriggerAutonomousBanter()}
          onChangeTab={setDockTab}
          onClose={() => {
            speech.stopSpeaking();
            setDockOpen(false);
          }}
          onSendMessage={(text) => void sendMessageToNpc(text)}
          onSendTranscriptToNpc={handleSendTranscriptToNpc}
          onLogLiveExchange={handleLogLiveExchange}
          onRetryLast={handleRetryLast}
          onDismissError={() => {
            setApiError(null);
            speech.clearSpeechError();
          }}
          onToggleAutoSpeak={() => {
            setAutoSpeak((prev) => {
              if (prev) speech.stopSpeaking();
              return !prev;
            });
          }}
          onToggleSpeechLang={() => {
            setSpeechLang((prev) =>
              prev === 'auto' ? 'hi-IN' : prev === 'hi-IN' ? 'en-US' : 'auto'
            );
          }}
          onToggleListening={speech.toggleListening}
          onSpeakMessage={(messageId, text, lang) =>
            speech.speak(text, activeProfile.voice, messageId, lang)
          }
          onStopSpeaking={speech.stopSpeaking}
        />
      </div>
    </div>
  );
}

export type NpcId = 'marco' | 'elena' | 'marcus';

export type WeatherOption = 'Heavy Neon Rain' | 'Clear Night' | 'Heatwave';

export type CityEventOption =
  | 'Downtown Bank Heist in Progress'
  | 'Police Checkpoint Lockdown'
  | 'Quiet Night';

export type NpcEmotion = 'Neutral' | 'Friendly' | 'Suspicious' | 'Angry' | 'Panicked';

export interface WorldState {
  /** Minutes elapsed since midnight (0 - 1439). Default 105 -> 01:45 AM */
  clockMinutes: number;
  clockRunning: boolean;
  weather: WeatherOption;
  cityEvent: CityEventOption;
}

export interface MemoryFact {
  id: string;
  fact: string;
  cityTime: string;
  emotionAtTime: NpcEmotion;
  createdAt: number;
}

export type SpeechLang = 'en-US' | 'hi-IN';

export type SpeechInputLang = 'auto' | SpeechLang;

export interface ChatMessage {
  id: string;
  sender: 'player' | 'npc' | 'system';
  text: string;
  cityTime: string;
  createdAt: number;
  lang?: SpeechLang;
  emotion?: NpcEmotion;
  trustDelta?: number;
  memoryAdded?: string | null;
  clueUnlocked?: string | null;
  contradictionCaught?: string | null;
  questOffered?: string | null;
}

export interface SharedClue {
  id: string;
  sourceNpcId: NpcId;
  sourceNpcName: string;
  title: string;
  detail: string;
  cityTime: string;
  discoveredAt: number;
}

export interface NpcRuntimeState {
  id: NpcId;
  trust: number;
  emotion: NpcEmotion;
  memories: MemoryFact[];
  messages: ChatMessage[];
  secretUnlocked: boolean;
  lastTrustDelta: number | null;
  activeGoal?: string;
  isBluffing?: boolean;
  contradictionsCaught?: number;
}

export interface NpcVoiceProfile {
  pitch: number;
  rate: number;
  label: string;
  preferredGender: 'male' | 'female';
}

export interface NpcProfile {
  id: NpcId;
  name: string;
  shortName: string;
  role: string;
  location: string;
  districtTag: string;
  portraitUrl: string;
  sceneUrl: string;
  accent: 'cyan' | 'amber' | 'magenta';
  initialTrust: number;
  initialEmotion: NpcEmotion;
  secretTitle: string;
  secretHint: string;
  voice: NpcVoiceProfile;
  openingLine: string;
  traits: string[];
}

export type NpcWorldAction =
  | 'tune_banshee'
  | 'espresso_boost'
  | 'pier9_sting'
  | null;

export interface WorldEffectsState {
  bansheeTuned: boolean;
  espressoBoostUntil: number;
  pier9StingActive: boolean;
  pier9Arrested: boolean;
}

export interface StreetRumor {
  id: string;
  fromNpcId: NpcId;
  fromNpcName: string;
  summary: string;
  sentiment: 'positive' | 'hostile';
  cityTime: string;
  createdAt: number;
}

export interface PlayerClaim {
  id: string;
  toldToNpcId: NpcId;
  toldToNpcName: string;
  claim: string;
  cityTime: string;
  createdAt: number;
}

export type SpatialObservationType =
  | 'speeding'
  | 'crash'
  | 'vehicle_arrival'
  | 'sunset_visit'
  | 'midnight_visit';

export interface WorldObservationEvent {
  id: string;
  type: SpatialObservationType;
  npcId: NpcId;
  summary: string;
  cityTime: string;
  createdAt: number;
}

export type QuestLandmarkId =
  | 'downtown_bank'
  | 'neon_garage'
  | 'midnight_cafe'
  | 'rooftop_overlook'
  | 'pier9'
  | 'marina_lounge';

export interface SideQuestOffer {
  title: string;
  objectiveText: string;
  targetLandmark: QuestLandmarkId;
  rewardSummary: string;
}

export interface SideQuest extends SideQuestOffer {
  id: string;
  giverNpcId: NpcId;
  giverNpcName: string;
  targetX: number;
  targetY: number;
  targetLabel: string;
  status: 'active' | 'completed';
  cityTime: string;
  createdAt: number;
}

export interface NpcBanterEvent {
  id: string;
  fromNpcId: NpcId;
  fromNpcName: string;
  toNpcId: NpcId;
  toNpcName: string;
  topic: string;
  lineA: string;
  lineB: string;
  cityTime: string;
  createdAt: number;
}

export interface SimulationState {
  world: WorldState;
  activeNpcId: NpcId;
  npcs: Record<NpcId, NpcRuntimeState>;
  clues: SharedClue[];
  rumors?: StreetRumor[];
  worldEffects?: WorldEffectsState;
  playerClaims?: PlayerClaim[];
  observations?: WorldObservationEvent[];
  sideQuests?: SideQuest[];
  banterLog?: NpcBanterEvent[];
  cityReputation?: number;
}

export interface NpcChatRequest {
  npcId: NpcId;
  playerMessage: string;
  world: {
    formattedTime: string;
    weather: WeatherOption;
    cityEvent: CityEventOption;
    dayNightPhase?: string;
  };
  currentTrust: number;
  currentEmotion: NpcEmotion;
  secretUnlocked: boolean;
  memories: string[];
  recentHistory: Array<{ sender: 'player' | 'npc'; text: string }>;
  knownClues: Array<{ sourceNpcName: string; title: string; detail: string }>;
  streetRumors?: string[];
  playerVehicleName?: string | null;
  worldEffects?: WorldEffectsState;
  activeGoal?: string;
  cityReputation?: number;
  playerClaimsAcrossCity?: Array<{
    toldToNpcName: string;
    claim: string;
    cityTime: string;
  }>;
  recentObservations?: string[];
  recentBanter?: string[];
  activeSideQuests?: Array<{
    giverNpcName: string;
    title: string;
    status: 'active' | 'completed';
  }>;
}

export interface NpcChatResponse {
  reply: string;
  replyLang: SpeechLang;
  emotion: NpcEmotion;
  trustChange: number;
  newMemoryFact: string | null;
  discoveredClue: {
    title: string;
    detail: string;
  } | null;
  secretRevealed: boolean;
  worldAction?: NpcWorldAction;
  rumorSpread?: string | null;
  isBluffing?: boolean;
  contradictionDetected?: string | null;
  playerClaimExtracted?: string | null;
  updatedGoal?: string | null;
  reputationDelta?: number;
  sideQuestOffer?: SideQuestOffer | null;
}

export interface AutonomousBanterRequest {
  fromNpcId: NpcId;
  toNpcId: NpcId;
  world: {
    formattedTime: string;
    weather: WeatherOption;
    cityEvent: CityEventOption;
    dayNightPhase?: string;
  };
  cityReputation: number;
  fromTrust: number;
  toTrust: number;
  recentRumors: string[];
  recentObservations: string[];
  knownClues: string[];
}

export interface AutonomousBanterResponse {
  topic: string;
  lineA: string;
  lineB: string;
}

export interface VoiceMemoryExtractRequest {
  npcId: NpcId;
  playerText: string;
  npcText: string;
  world: {
    formattedTime: string;
    weather: WeatherOption;
    cityEvent: CityEventOption;
  };
  currentTrust: number;
  currentEmotion: NpcEmotion;
  secretUnlocked: boolean;
  memories: string[];
}

export interface VoiceMemoryExtractResponse {
  emotion: NpcEmotion;
  trustChange: number;
  newMemoryFact: string | null;
  discoveredClue: {
    title: string;
    detail: string;
  } | null;
  secretRevealed: boolean;
  worldAction: NpcWorldAction;
  rumorSpread: string | null;
}

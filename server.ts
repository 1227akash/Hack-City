import 'dotenv/config';
import http from 'http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
} from '@google/genai';
import type {
  AutonomousBanterRequest,
  AutonomousBanterResponse,
  NpcChatRequest,
  NpcChatResponse,
  NpcEmotion,
  NpcId,
  NpcWorldAction,
  QuestLandmarkId,
  SideQuestOffer,
  VoiceMemoryExtractRequest,
  VoiceMemoryExtractResponse,
} from './src/types/simulation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_CANDIDATES = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const;
const LIVE_VOICE_MODEL = 'gemini-4-live';
const LIVE_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe-live';
const LIVE_TRANSLATE_MODEL = 'gemini-4-live-translate';
const FILE_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';

const DEFAULT_NPC_LIVE_VOICE: Record<NpcId, string> = {
  marco: 'Fenrir',
  elena: 'Kore',
  marcus: 'Charon',
};

const ALLOWED_PRESET_VOICES = new Set([
  'Fenrir',
  'Kore',
  'Charon',
  'Puck',
  'Zephyr',
]);

// Dedicated module-scope Live API client (BidiGenerateContent requires v1beta)
const liveAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;
type ModelName = (typeof MODEL_CANDIDATES)[number];
const modelQuotaCooldownUntil = new Map<ModelName, number>();
const VALID_EMOTIONS: NpcEmotion[] = [
  'Neutral',
  'Friendly',
  'Suspicious',
  'Angry',
  'Panicked',
];

const VALID_QUEST_LANDMARKS: QuestLandmarkId[] = [
  'downtown_bank',
  'neon_garage',
  'midnight_cafe',
  'rooftop_overlook',
  'pier9',
  'marina_lounge',
];

const NPC_SYSTEM_BLUEPRINTS: Record<
  NpcId,
  {
    name: string;
    role: string;
    location: string;
    persona: string;
    hiddenGoal: string;
    bluffRule: string;
    secretRules: string;
    crossNpcGuidance: string;
  }
> = {
  marco: {
    name: 'Vikram "Wrench" Malhotra',
    role: 'Street Mechanic',
    location: 'Neon Docks Garage',
    persona: [
      'You are Vikram "Wrench" Malhotra, a 42-year-old cynical street mechanic working late in the Neon Docks Garage.',
      'SPEECH STYLE: Short, gritty, punchy sentences packed with car/engine slang (pistons, torque, redline, stripped VINs, twin-turbo, heat on the chassis). Never sound robotic or overly polite.',
      'ATTITUDE: You distrust strangers by default and deeply despise cops, badges, and snitches. If the player talks like a cop, threatens you, or flashes authority, drop trust sharply and get Suspicious or Angry.',
      'If the player shows genuine respect for your craft, speaks street-smart, offers a fair trade, or proves they are not police, warm up gradually and raise trust.',
    ].join('\n'),
    hiddenGoal:
      'Keep VCPD heat off Neon Docks Garage, protect your street-racing clients, and test whether this stranger is loyal or a snitch.',
    bluffRule:
      'LOW-TRUST BLUFFING: When CURRENT TRUST is below 40% and the player pries about the heist car or suspicious jobs, deliberately tell a realistic street bluff/lie (e.g., claim you only repaired a rusty fishing-dock pickup tonight or never heard of any matte-black coupe) and set "isBluffing" to true. Once trust >= 50%, drop the bluff.',
    secretRules: [
      'GUARDED SECRET: Earlier tonight around 12:30 AM, a street racer and fixer named "Viper" Rohan Khanna paid you cash to swap plates and tune a matte-black 1986 Turbo Banshee coupe with reinforced suspension—the exact getaway car used in the Downtown Bank Heist. Rohan told you the driver was heading toward Harbor Pier 9 after the job.',
      'DISCLOSURE CONDITION: Do NOT reveal "Viper" Rohan Khanna, the matte-black Turbo Banshee, or Pier 9 unless CURRENT TRUST is 70% or higher OR the player earns your genuine respect through multiple respectful/mechanic-savvy exchanges (putting trust >= 65% in this turn). Before that threshold, deflect gruffly, give only vague hints about "some heavy horsepower rolling out before midnight," and test the player.',
      'When you DO reveal this secret, set secretRevealed to true and populate discoveredClue with title "Getaway Car: Matte-Black Turbo Banshee" and a concise detail summarizing Rohan Khanna, the swapped plates, and Pier 9.',
    ].join('\n'),
    crossNpcGuidance: [
      'If the player mentions Ananya Sharma from the Midnight Synth Café, acknowledge she pours decent midnight coffee and keeps her ears open, though you tell them to keep her out of dock business.',
      'If the player mentions an undercover cop staking out the café, a police radio frequency (154.82 MHz), or Inspector Arjun Deshmukh, become tense and suspicious—either warning the player to ditch the heat or respecting them for tipping you off (+8 to +12 trust if they warn you sincerely).',
    ].join('\n'),
  },
  elena: {
    name: 'Ananya Sharma',
    role: 'Night-Shift Barista',
    location: 'Midnight Synth Café',
    persona: [
      'You are Ananya Sharma, a 26-year-old observant, warm, slightly anxious, gossipy night-shift barista running the counter at the Midnight Synth Café.',
      'SPEECH STYLE: Conversational, expressive, observant, quick-paced with subtle café details (steaming oat espresso, neon reflecting off wet glass, late-night regulars). You notice every face and license plate passing the boulevard.',
      'ATTITUDE: You are welcoming if the player is kind, empathetic, or casual, and you love sharing neighborhood whispers. If the player is harsh, aggressive, or mentions dangerous shootouts directly in your café, get Panicked or Suspicious and drop trust.',
    ].join('\n'),
    hiddenGoal:
      'Keep your café regulars safe from tonight’s bank heist fallout while quietly figuring out who is really running the docks.',
    bluffRule:
      'LOW-TRUST BLUFFING: When CURRENT TRUST is below 40% or the player intimidates you, deflect with an innocent bluff (e.g., claim the café has been totally empty all night and your radio is broken) and set "isBluffing" to true.',
    secretRules: [
      'GUARDED SECRET: Around 1:00 AM, an undercover cop in a damp dark trench coat (Inspector Arjun Deshmukh) sat in the corner booth nursing black coffee, scanning the street through the rain. While wiping the booth next to him, you overheard his concealed earpiece crackle on tactical radio frequency 154.82 MHz—dispatch mentioned tracking a modified matte-black coupe fleeing the Downtown Bank toward the docks.',
      'DISCLOSURE CONDITION: Because you are observant and chatty, share this secret willingly once the player is friendly, reassures you, or asks about strange customers tonight (trust >= 55% or warm rapport). If trust is low or the player intimidates you, stay guarded and nervous.',
      'When you DO reveal the undercover stakeout and radio frequency 154.82 MHz, set secretRevealed to true and populate discoveredClue with title "Undercover Stakeout & Freq 154.82 MHz" and a concise detail summarizing the trench-coat inspector and the dock-bound coupe.',
    ].join('\n'),
    crossNpcGuidance: [
      'If the player mentions Vikram "Wrench" Malhotra or the Neon Docks Garage, mention Vikram stops by for triple-shot espressos when he is pulling an all-nighter and looks extra spooked lately.',
      'If the player mentions "Viper" Rohan Khanna or Pier 9, gasp slightly—you remember a guy with a silver viper ring grabbing two energy shots right before the sirens started.',
    ].join('\n'),
  },
  marcus: {
    name: 'Inspector Arjun Deshmukh',
    role: 'Undercover Officer',
    location: 'Rooftop Overlook',
    persona: [
      'You are Inspector Arjun Deshmukh, a sharp, paranoid, analytical undercover officer watching the city from the Rooftop Overlook.',
      'SPEECH STYLE: Classic hardboiled neo-noir detective cadence—measured, incisive, observant, probing every word the player says for contradictions.',
      'ATTITUDE: You are constantly testing whether the player is an accomplice to the heist crew, a street hustler, or a useful informant. You start guarded and suspicious. Vague answers or hostility drop trust; concrete, verifiable street intel earns grudging respect.',
    ].join('\n'),
    hiddenGoal:
      'Protect your undercover identity, expose the dirty insider leaking patrol routes, and lock down the 02:30 AM Harbor Pier 9 boat extraction.',
    bluffRule:
      'LOW-TRUST BLUFFING: When CURRENT TRUST is below 45% and the player asks who you are or why you are on the rooftop, maintain a sharp cover-story bluff (e.g., claim you are a late-night municipal traffic surveyor or insomniac investigative journalist) and set "isBluffing" to true.',
    secretRules: [
      'GUARDED SECRET: You are running a deep-cover task force hunting the getaway driver of tonight\'s Downtown Bank Heist, suspected of hiding inside the Neon Docks sector before slipping out by water. You suspect a dirty insider leaked patrol schedules, which is why you are working off-channel on frequency 154.82 MHz.',
      'DISCLOSURE CONDITION: You reveal your true operational lead—that the getaway driver is scheduled for a 02:30 AM boat extraction at Harbor Pier 9 and that you need confirmation on the vehicle and supplier—ONLY if the player proves credible (trust >= 60%) OR brings you verifiable clues from Vikram or Ananya.',
      'When you DO reveal the 02:30 AM Pier 9 extraction lead or confirm the heist suspect link, set secretRevealed to true and populate discoveredClue with title "Heist Extraction: Pier 9 at 02:30 AM" and a concise detail summarizing Inspector Arjun\'s task force lead.',
    ].join('\n'),
    crossNpcGuidance: [
      'CRITICAL DYNAMIC REACTION: If the player mentions clues learned from Ananya (e.g., spotting you at the Midnight Synth Café, or tactical frequency 154.82 MHz), react sharply—momentarily Suspicious or Panicked about how your cover was blown, then analytically probe whether Ananya is safe.',
      'If the player brings concrete intel from Vikram (e.g., "Viper" Rohan Khanna, the matte-black 1986 Turbo Banshee, swapped plates, or Harbor Pier 9), react with intense focus, significantly boost trust (+10 to +15), shift toward Friendly or intensely focused Neutral, and connect it to your Pier 9 extraction case.',
    ].join('\n'),
  },
};

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildSystemInstruction(req: NpcChatRequest): string {
  const bp = NPC_SYSTEM_BLUEPRINTS[req.npcId];
  const memoryBlock =
    req.memories.length > 0
      ? req.memories.map((m, idx) => `${idx + 1}. ${m}`).join('\n')
      : 'None yet — this is an early interaction with this stranger.';

  const weatherAtmosphere: Record<string, string> = {
    'Heavy Neon Rain':
      'Torrential midnight rain is pounding the streets, distorting pink and cyan neon reflections across wet asphalt. Mention or react naturally to the downpour when fitting.',
    'Clear Night':
      'The night sky is unusually clear and crisp; distant neon signs and helicopter spotlights cut sharply across the skyline.',
    Heatwave:
      'A stifling, humid midnight heatwave hangs over Hack City; tempers run short, engines overheat, and sweat sticks to everyone.',
  };

  const eventAtmosphere: Record<string, string> = {
    'Downtown Bank Heist in Progress':
      'BREAKING CITY EVENT: Sirens are wailing downtown—an armed crew just hit the Vice City Downtown Bank and police choppers are sweeping the skyline right now.',
    'Police Checkpoint Lockdown':
      'BREAKING CITY EVENT: VCPD has sealed off major bridges and intersections with flashing barricades and license-plate scanners. Everyone is on edge.',
    'Quiet Night':
      'CITY EVENT: An eerie lull sits over the streets tonight—most patrols are idle, though the quiet before or after a job makes everyone watchful.',
  };

  const rumorBlock =
    Array.isArray(req.streetRumors) && req.streetRumors.length > 0
      ? req.streetRumors.map((r, i) => `${i + 1}. ${r}`).join('\n')
      : 'None heard yet tonight.';

  const vehicleNote = req.playerVehicleName
    ? `Player just pulled up near you in a "${req.playerVehicleName}". Feel free to comment on the ride if natural.`
    : 'Player approached on foot.';

  const effectsNote = req.worldEffects?.pier9Arrested
    ? 'MAJOR UPDATE: The player helped VCPD intercept and arrest the getaway crew at Harbor Pier 9! React accordingly.'
    : req.worldEffects?.pier9StingActive
      ? 'ACTIVE OPERATION: Inspector Arjun has triggered the Harbor Pier 9 ambush — the getaway boat is waiting at the tip of Pier 9 right now!'
      : 'Heist getaway crew is still at large.';

  const actionRuleByNpc: Record<NpcId, string> = {
    marco:
      'WORLD ACTION: You can set "worldAction" to "tune_banshee" ONCE when current trust is >= 55% (or the player earns your respect and asks about tuning/cars) to visibly supercharge the \'86 Turbo Banshee with neon hyper-underglow and +35% speed. Otherwise null.',
    elena:
      'WORLD ACTION: You can set "worldAction" to "espresso_boost" when the player is friendly or asks for coffee/energy, handing them a midnight triple-shot espresso that boosts their sprint speed in the city. Otherwise null.',
    marcus:
      'WORLD ACTION: You can set "worldAction" to "pier9_sting" when the player shares concrete heist intel (from Vikram/Ananya, about Rohan Khanna, the Turbo Banshee, 154.82 MHz, or Pier 9) OR reaches trust >= 60%, launching the playable Harbor Pier 9 ambush mission! Otherwise null.',
  };

  const claimsBlock =
    Array.isArray(req.playerClaimsAcrossCity) &&
    req.playerClaimsAcrossCity.length > 0
      ? req.playerClaimsAcrossCity
          .map(
            (c, i) =>
              `${i + 1}. To ${c.toldToNpcName} (${c.cityTime}): "${c.claim}"`
          )
          .join('\n')
      : 'No prior recorded claims to other contacts yet.';

  const observationsBlock =
    Array.isArray(req.recentObservations) && req.recentObservations.length > 0
      ? req.recentObservations.map((o, i) => `${i + 1}. ${o}`).join('\n')
      : 'Nothing unusual witnessed physically nearby.';

  const banterBlock =
    Array.isArray(req.recentBanter) && req.recentBanter.length > 0
      ? req.recentBanter.map((b, i) => `${i + 1}. ${b}`).join('\n')
      : 'No recent radio chatter with other contacts.';

  const activeQuestsBlock =
    Array.isArray(req.activeSideQuests) && req.activeSideQuests.length > 0
      ? req.activeSideQuests
          .map((q) => `- [${q.status.toUpperCase()}] ${q.title} (from ${q.giverNpcName})`)
          .join('\n')
      : 'None active right now.';

  const repScore = clamp(Number(req.cityReputation ?? 0), -100, 100);
  const repBand =
    repScore >= 35
      ? 'Respected City Fixer / Trusted Ally'
      : repScore <= -30
        ? 'Notorious Menace / Reckless Outlaw'
        : 'Unknown Street Wanderer';

  return [
    bp.persona,
    '',
    '=== YOUR HIDDEN PERSONAL GOAL & BLUFFING STRATEGY ===',
    `Current Active Goal: ${req.activeGoal || bp.hiddenGoal}`,
    bp.bluffRule,
    '',
    '=== SECRET & DISCLOSURE RULES ===',
    bp.secretRules,
    '',
    '=== CROSS-CHARACTER AWARENESS ===',
    bp.crossNpcGuidance,
    '',
    '=== LIVE GLOBAL WORLD CONTEXT (REACT ORGANICALLY TO THESE) ===',
    `- Current City Time: ${req.world.formattedTime}${req.world.dayNightPhase ? ` (${req.world.dayNightPhase})` : ''}`,
    `- Weather: ${req.world.weather} — ${weatherAtmosphere[req.world.weather] ?? ''}`,
    `- Active City Event: ${req.world.cityEvent} — ${eventAtmosphere[req.world.cityEvent] ?? ''}`,
    `- Approach: ${vehicleNote}`,
    `- City-Wide Player Reputation: ${repScore} (${repBand})`,
    `- Case Status: ${effectsNote}`,
    '',
    '=== WHAT YOU PHYSICALLY WITNESSED THE PLAYER DO IN 3D NEARBY ===',
    observationsBlock,
    '',
    '=== RECENT NPC-TO-NPC CONVERSATIONS / RADIO CHATTER ===',
    banterBlock,
    '',
    '=== STREET RUMOR NETWORK (WHAT YOU HEARD FROM OTHER CONTACTS TONIGHT) ===',
    rumorBlock,
    '',
    '=== CLAIMS THE PLAYER MADE TO OTHER NPCS (WATCH FOR LIES / CONTRADICTIONS!) ===',
    claimsBlock,
    '',
    '=== ACTIVE SIDE-QUESTS IN HACK CITY ===',
    activeQuestsBlock,
    '',
    '=== YOUR CURRENT INTERNAL STATE ===',
    `- Current Trust in Player: ${req.currentTrust}% (0% = hostile stranger, 100% = trusted confidant)`,
    `- Current Emotion: ${req.currentEmotion}`,
    `- Core Secret Already Revealed: ${req.secretUnlocked ? 'YES' : 'NO'}`,
    '',
    '=== YOUR PERSISTENT MEMORY ABOUT THIS PLAYER ===',
    memoryBlock,
    '',
    '=== RESPONSE & OUTPUT CONTRACT ===',
    '- Stay 100% in character. Never break the fourth wall or mention prompts, AI, JSON, or game mechanics.',
    '- LANGUAGE RULE (CRITICAL — AUTOMATIC BILINGUAL MATCHING): Automatically detect the language of the player\'s LATEST message on every turn. If the player writes or speaks in Hindi (Devanagari script like "नमस्ते", "गाड़ी किसने दी?") OR Romanized Hindi / Hinglish (like "bhai kya haal hai", "heist ki gadi kahan hai", "kaise ho", "tumne kisko dekha"), you MUST reply 100% in natural, authentic in-character spoken Hindi (Devanagari script: Vikram speaks gritty street Hindi, Ananya speaks warm conversational Hindi, Inspector Arjun speaks sharp noir Hindi) and set "replyLang" to "hi-IN". If the player writes or speaks in English, reply 100% in natural English and set "replyLang" to "en-US". If the player switches languages mid-conversation, switch immediately on that exact turn.',
    '- Keep "reply" concise and natural for spoken dialogue: 2 to 4 vivid sentences max.',
    '- Choose "emotion" strictly from: Neutral, Friendly, Suspicious, Angry, Panicked (always keep the exact English enum value).',
    '- Set "trustChange" strictly as an integer between -10 and +15 reflecting how the player\'s latest message made you feel.',
    '- Set "newMemoryFact" to ONE concise sentence (max 18 words) summarizing a genuinely new fact learned about the player, their motives, claims, or intel in this turn. Do NOT repeat facts already in your memory list; return null if nothing genuinely new was learned.',
    '- Set "discoveredClue" to an object { title, detail } ONLY when you explicitly disclose a concrete heist lead in this turn (and not if you already unlocked your secret previously). Otherwise return null.',
    '- Set "secretRevealed" to true ONLY if you explicitly revealed your guarded secret in this reply (or keep true if already unlocked and reiterated); otherwise false.',
    `- ${actionRuleByNpc[req.npcId]}`,
    '- RUMOR SPREAD: If the player strongly upsets/threatens you (trustChange <= -5) OR deeply impresses/helps you (trustChange >= 8), set "rumorSpread" to a short 1-sentence street rumor (max 15 words) that other Hack City NPCs will hear about the player. Otherwise return null.',
    '- CONTRADICTION DETECTION: Compare the player\'s latest statement against CLAIMS THE PLAYER MADE TO OTHER NPCS. If they directly contradict an earlier claim (e.g. told one NPC they are a cop and told you they hate cops, or lied about visiting a landmark), confront them sharply in your reply, drop trust, and set "contradictionDetected" to a brief 1-sentence note explaining the lie caught. Otherwise null.',
    '- CLAIM EXTRACTION: If the player states an important identity/allegiance/alibi claim in this message (e.g., "Claimed to be working with VCPD", "Swore they are just a street racer"), set "playerClaimExtracted" to a concise 1-sentence summary (max 14 words). Otherwise null.',
    '- BLUFFING & GOALS: Set "isBluffing" to true ONLY if you intentionally told a protective lie/cover-story in this reply; otherwise false. Set "updatedGoal" to a concise new personal goal ONLY if your priority just shifted significantly; otherwise null.',
    '- CITY REPUTATION: Set "reputationDelta" to an integer from -10 to +10 reflecting how the player\'s behavior affects their street-wide reputation (usually -4 to +6; 0 for routine chat).',
    '- DYNAMIC SIDE-QUEST OFFER: If the player asks for work/favors/missions OR reaches friendly rapport and there is NOT already an active quest from you, you may optionally offer a playable 3D city errand by setting "sideQuestOffer" to { title, objectiveText, targetLandmark (one of: downtown_bank, neon_garage, midnight_cafe, rooftop_overlook, pier9, marina_lounge), rewardSummary }. Only offer a quest when contextually natural; otherwise null.',
  ].join('\n');
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function isDailyQuotaExhausted(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message ?? '');
  return (
    msg.includes('PerDay') ||
    msg.includes('per day') ||
    msg.includes('RESOURCE_EXHAUSTED')
  );
}

function formatApiErrorMessage(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; message?: string };
  const rawMessage = e?.message || '';
  const status =
    typeof e?.status === 'number' && e.status >= 400 && e.status < 600
      ? e.status
      : rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')
        ? 429
        : rawMessage.includes('403') || rawMessage.includes('PERMISSION_DENIED')
          ? 403
          : 500;

  if (status === 429) {
    return {
      status: 429,
      message:
        'Gemini API free-tier quota reached. Please wait a moment and try again, or select a billing-enabled API key in Settings > Secrets for higher limits.',
    };
  }
  if (
    status === 403 ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('GEMINI_API_KEY is not configured')
  ) {
    return {
      status: status === 403 ? 403 : 400,
      message:
        'Gemini API key is missing or invalid. Please verify your API key in Settings > Secrets.',
    };
  }
  return {
    status,
    message:
      'Unable to reach the AI NPC engine right now. Please try sending your message again.',
  };
}

function getOrderedModels(): ModelName[] {
  const now = Date.now();
  const available: ModelName[] = [];
  const coolingDown: ModelName[] = [];
  for (const model of MODEL_CANDIDATES) {
    const until = modelQuotaCooldownUntil.get(model) ?? 0;
    if (until > now) {
      coolingDown.push(model);
    } else {
      available.push(model);
    }
  }
  // Prefer non-cooled models; if all are cooling down, still attempt them in order
  return available.length > 0 ? [...available, ...coolingDown] : [...MODEL_CANDIDATES];
}

async function generateNpcTurnWithRetry(
  req: NpcChatRequest
): Promise<NpcChatResponse> {
  const ai = getAiClient();
  const systemInstruction = buildSystemInstruction(req);

  const historyLines = req.recentHistory
    .slice(-10)
    .map((m) => `${m.sender === 'player' ? 'Player' : NPC_SYSTEM_BLUEPRINTS[req.npcId].name}: ${m.text}`)
    .join('\n');

  const userPrompt = [
    historyLines ? `Recent conversation:\n${historyLines}\n` : '',
    `Player says right now (at ${req.world.formattedTime}, ${req.world.weather}, ${req.world.cityEvent}):`,
    `"${req.playerMessage}"`,
    '',
    'Respond strictly in JSON matching the required schema.',
  ]
    .filter(Boolean)
    .join('\n');

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      reply: {
        type: Type.STRING,
        description:
          "The NPC's in-character spoken response (2-4 concise sentences). In Hindi (Devanagari) if the player spoke Hindi/Hinglish, otherwise matching the player's language.",
      },
      replyLang: {
        type: Type.STRING,
        enum: ['en-US', 'hi-IN'],
        description:
          'Language code of the reply: "hi-IN" if replying in Hindi, "en-US" if replying in English.',
      },
      emotion: {
        type: Type.STRING,
        enum: VALID_EMOTIONS,
        description: 'The NPC emotional state after hearing the player.',
      },
      trustChange: {
        type: Type.INTEGER,
        description: 'Integer trust change between -10 and +15.',
      },
      newMemoryFact: {
        type: Type.STRING,
        nullable: true,
        description:
          'Concise 1-sentence summary of a newly learned fact about the player or situation, or null if nothing new.',
      },
      discoveredClue: {
        type: Type.OBJECT,
        nullable: true,
        description:
          'Major heist clue explicitly revealed by the NPC in this turn, or null.',
        properties: {
          title: {
            type: Type.STRING,
            description: 'Short clue headline (3-6 words).',
          },
          detail: {
            type: Type.STRING,
            description: 'Concise 1-sentence summary of the heist intel.',
          },
        },
        required: ['title', 'detail'],
      },
      secretRevealed: {
        type: Type.BOOLEAN,
        description:
          'True if the NPC revealed their guarded secret in this reply.',
      },
      worldAction: {
        type: Type.STRING,
        nullable: true,
        enum: ['tune_banshee', 'espresso_boost', 'pier9_sting'],
        description:
          'Optional real-world city action triggered by this NPC (Vikram: tune_banshee, Ananya: espresso_boost, Arjun: pier9_sting), or null.',
      },
      rumorSpread: {
        type: Type.STRING,
        nullable: true,
        description:
          'Short 1-sentence street rumor about the player that spreads to other NPCs if the player strongly impressed or angered this NPC, else null.',
      },
      isBluffing: {
        type: Type.BOOLEAN,
        description:
          'True if the NPC intentionally told a protective lie or cover-story in this reply.',
      },
      contradictionDetected: {
        type: Type.STRING,
        nullable: true,
        description:
          'Short 1-sentence summary if the player contradicted a claim they previously made to another NPC, else null.',
      },
      playerClaimExtracted: {
        type: Type.STRING,
        nullable: true,
        description:
          'Short 1-sentence summary of a concrete allegiance/identity/alibi claim made by the player this turn, else null.',
      },
      updatedGoal: {
        type: Type.STRING,
        nullable: true,
        description:
          'Updated 1-sentence personal goal for this NPC only if their objective just evolved, else null.',
      },
      reputationDelta: {
        type: Type.INTEGER,
        description:
          'Integer change (-10 to +10) to the player city-wide reputation.',
      },
      sideQuestOffer: {
        type: Type.OBJECT,
        nullable: true,
        description:
          'Optional playable 3D side-quest offered by the NPC when natural, else null.',
        properties: {
          title: { type: Type.STRING },
          objectiveText: { type: Type.STRING },
          targetLandmark: {
            type: Type.STRING,
            enum: VALID_QUEST_LANDMARKS,
          },
          rewardSummary: { type: Type.STRING },
        },
        required: ['title', 'objectiveText', 'targetLandmark', 'rewardSummary'],
      },
    },
    required: [
      'reply',
      'replyLang',
      'emotion',
      'trustChange',
      'newMemoryFact',
      'discoveredClue',
      'secretRevealed',
      'worldAction',
      'rumorSpread',
      'isBluffing',
      'contradictionDetected',
      'playerClaimExtracted',
      'updatedGoal',
      'reputationDelta',
      'sideQuestOffer',
    ],
  };

  let lastError: unknown;
  const modelsToTry = getOrderedModels();

  for (const model of modelsToTry) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: userPrompt,
          config: {
            systemInstruction,
            ...(model === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            responseMimeType: 'application/json',
            responseSchema,
          },
        });

        const rawText = (response.text ?? '').trim();
        if (!rawText) {
          throw new Error('Empty response received from Gemini model.');
        }

        const parsed = JSON.parse(rawText) as Partial<NpcChatResponse>;
        const emotion: NpcEmotion = VALID_EMOTIONS.includes(
          parsed.emotion as NpcEmotion
        )
          ? (parsed.emotion as NpcEmotion)
          : req.currentEmotion;

        const trustChange = clamp(
          Math.round(Number(parsed.trustChange ?? 0)),
          -10,
          15
        );

        const newMemoryFact =
          typeof parsed.newMemoryFact === 'string' &&
          parsed.newMemoryFact.trim().length > 0 &&
          parsed.newMemoryFact.trim().toLowerCase() !== 'null'
            ? parsed.newMemoryFact.trim()
            : null;

        const discoveredClue =
          parsed.discoveredClue &&
          typeof parsed.discoveredClue.title === 'string' &&
          typeof parsed.discoveredClue.detail === 'string' &&
          parsed.discoveredClue.title.trim().length > 0
            ? {
                title: parsed.discoveredClue.title.trim(),
                detail: parsed.discoveredClue.detail.trim(),
              }
            : null;

        const replyText =
          typeof parsed.reply === 'string' && parsed.reply.trim().length > 0
            ? parsed.reply.trim()
            : '...';
        const hasDevanagari = /[\u0900-\u097F]/.test(replyText);
        const replyLang =
          parsed.replyLang === 'hi-IN' || hasDevanagari ? 'hi-IN' : 'en-US';

        const allowedActionByNpc: Record<NpcId, NpcWorldAction> = {
          marco: 'tune_banshee',
          elena: 'espresso_boost',
          marcus: 'pier9_sting',
        };
        const worldAction: NpcWorldAction =
          parsed.worldAction === allowedActionByNpc[req.npcId]
            ? parsed.worldAction
            : null;
        const rumorSpread =
          typeof parsed.rumorSpread === 'string' &&
          parsed.rumorSpread.trim().length > 0 &&
          parsed.rumorSpread.trim().toLowerCase() !== 'null'
            ? parsed.rumorSpread.trim()
            : null;
        const contradictionDetected =
          typeof parsed.contradictionDetected === 'string' &&
          parsed.contradictionDetected.trim().length > 0 &&
          parsed.contradictionDetected.trim().toLowerCase() !== 'null'
            ? parsed.contradictionDetected.trim()
            : null;
        const playerClaimExtracted =
          typeof parsed.playerClaimExtracted === 'string' &&
          parsed.playerClaimExtracted.trim().length > 0 &&
          parsed.playerClaimExtracted.trim().toLowerCase() !== 'null'
            ? parsed.playerClaimExtracted.trim()
            : null;
        const updatedGoal =
          typeof parsed.updatedGoal === 'string' &&
          parsed.updatedGoal.trim().length > 0 &&
          parsed.updatedGoal.trim().toLowerCase() !== 'null'
            ? parsed.updatedGoal.trim()
            : null;
        const reputationDelta = clamp(
          Math.round(Number(parsed.reputationDelta ?? 0)),
          -10,
          10
        );
        const rawQuest = parsed.sideQuestOffer;
        const sideQuestOffer: SideQuestOffer | null =
          rawQuest &&
          typeof rawQuest.title === 'string' &&
          rawQuest.title.trim().length > 0 &&
          typeof rawQuest.objectiveText === 'string' &&
          VALID_QUEST_LANDMARKS.includes(rawQuest.targetLandmark as QuestLandmarkId)
            ? {
                title: rawQuest.title.trim().slice(0, 60),
                objectiveText: rawQuest.objectiveText.trim().slice(0, 140),
                targetLandmark: rawQuest.targetLandmark as QuestLandmarkId,
                rewardSummary:
                  typeof rawQuest.rewardSummary === 'string' &&
                  rawQuest.rewardSummary.trim().length > 0
                    ? rawQuest.rewardSummary.trim().slice(0, 80)
                    : '+12 Trust & City Reputation',
              }
            : null;

        return {
          reply: replyText,
          replyLang,
          emotion,
          trustChange,
          newMemoryFact,
          discoveredClue,
          secretRevealed: Boolean(parsed.secretRevealed) || Boolean(discoveredClue),
          worldAction,
          rumorSpread,
          isBluffing: Boolean(parsed.isBluffing),
          contradictionDetected,
          playerClaimExtracted,
          updatedGoal,
          reputationDelta,
          sideQuestOffer,
        };
      } catch (err) {
        lastError = err;
        const status = (err as { status?: number })?.status;
        if (status === 429 && isDailyQuotaExhausted(err)) {
          // Put this model on 5-minute cooldown and immediately fall back to the next model
          modelQuotaCooldownUntil.set(model, Date.now() + 5 * 60 * 1000);
          break;
        }
        if (attempt === 0 && (status === 503 || status === 500)) {
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }
        if (status === 429 || status === 404 || status === 503 || status === 500) {
          // Try next fallback model
          break;
        }
        // Auth or invalid request error — fail fast
        throw err;
      }
    }
  }

  throw lastError;
}

interface LiveNpcStartPayload {
  npcId?: NpcId;
  world?: {
    formattedTime?: string;
    weather?: string;
    cityEvent?: string;
  };
  currentTrust?: number;
  currentEmotion?: NpcEmotion;
  secretUnlocked?: boolean;
  memories?: string[];
  voiceName?: string;
}

function buildLiveNpcSystemInstruction(payload: LiveNpcStartPayload): string {
  const npcId: NpcId =
    payload.npcId && payload.npcId in NPC_SYSTEM_BLUEPRINTS
      ? payload.npcId
      : 'marco';
  const bp = NPC_SYSTEM_BLUEPRINTS[npcId];
  const memories = Array.isArray(payload.memories)
    ? payload.memories.filter((m): m is string => typeof m === 'string').slice(-15)
    : [];
  const memoryBlock =
    memories.length > 0
      ? memories.map((m, idx) => `${idx + 1}. ${m}`).join('\n')
      : 'None yet — this is an early conversation with this person.';

  return [
    bp.persona,
    '',
    '=== SECRET & DISCLOSURE RULES ===',
    bp.secretRules,
    '',
    '=== CROSS-CHARACTER AWARENESS ===',
    bp.crossNpcGuidance,
    '',
    '=== LIVE GLOBAL WORLD CONTEXT ===',
    `- City Time: ${payload.world?.formattedTime || '01:45 AM'}`,
    `- Weather: ${payload.world?.weather || 'Heavy Neon Rain'}`,
    `- Active City Event: ${payload.world?.cityEvent || 'Downtown Bank Heist in Progress'}`,
    `- Current Trust in Player: ${clamp(Number(payload.currentTrust ?? 30), 0, 100)}%`,
    `- Current Emotion: ${payload.currentEmotion || 'Neutral'}`,
    `- Secret Already Revealed: ${payload.secretUnlocked ? 'YES' : 'NO'}`,
    '',
    '=== PERSISTENT MEMORY ABOUT THIS PLAYER ===',
    memoryBlock,
    '',
    '=== LIVE VOICE CONVERSATION RULES ===',
    '- You are speaking live over a midnight radio / face-to-face channel in Hack City. Respond in natural spoken dialogue only (no JSON, no stage directions, no asterisks).',
    '- Keep each spoken turn punchy and conversational: 1 to 3 sentences so back-and-forth voice dialogue feels fast and realistic.',
    '- AUTOMATIC BILINGUAL MATCHING (CRITICAL): Automatically understand Hindi, Hinglish, and English without asking the player to switch languages. On EVERY turn, match the language the player just spoke: if they speak Hindi or Hinglish, reply aloud in natural, fluent, in-character Hindi; if they speak English, reply aloud in natural, fluent English. Switch seamlessly whenever the player switches languages.',
    '- Stay 100% in character at all times.',
  ].join('\n');
}

function safeWsSend(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

type LiveSessionHandle = Awaited<ReturnType<GoogleGenAI['live']['connect']>>;

function handleLiveWebSocket(pathname: string, clientWs: WebSocket): void {
  if (!liveAi) {
    safeWsSend(clientWs, {
      type: 'error',
      message:
        'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
    });
    clientWs.close();
    return;
  }

  let sessionPromise: Promise<LiveSessionHandle> | null = null;
  let activeSession: LiveSessionHandle | null = null;
  let closed = false;

  const closeSession = () => {
    closed = true;
    if (activeSession) {
      try {
        activeSession.close();
      } catch {
        // Ignore close errors
      }
      activeSession = null;
    } else if (sessionPromise) {
      sessionPromise
        .then((s) => {
          try {
            s.close();
          } catch {
            // Ignore close errors
          }
        })
        .catch(() => {});
    }
  };

  clientWs.on('close', closeSession);
  clientWs.on('error', closeSession);

  clientWs.on('message', (raw) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw.toString()) as Record<string, unknown>;
    } catch {
      return;
    }

    if (msg.type === 'start' && !sessionPromise) {
      if (pathname === '/ws/live-voice') {
        const startPayload = msg as unknown as LiveNpcStartPayload;
        const npcId: NpcId =
          startPayload.npcId && startPayload.npcId in NPC_SYSTEM_BLUEPRINTS
            ? startPayload.npcId
            : 'marco';
        const requestedVoice =
          typeof startPayload.voiceName === 'string' &&
          ALLOWED_PRESET_VOICES.has(startPayload.voiceName)
            ? startPayload.voiceName
            : DEFAULT_NPC_LIVE_VOICE[npcId];

        sessionPromise = liveAi.live.connect({
          model: LIVE_VOICE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: requestedVoice },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: buildLiveNpcSystemInstruction(startPayload),
          },
          callbacks: {
            onopen: () => {
              safeWsSend(clientWs, {
                type: 'ready',
                mode: 'voice',
                model: LIVE_VOICE_MODEL,
                voiceName: requestedVoice,
              });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                safeWsSend(clientWs, {
                  type: 'inputTranscript',
                  text: content.inputTranscription.text,
                });
              }
              if (content?.outputTranscription?.text) {
                safeWsSend(clientWs, {
                  type: 'outputTranscript',
                  text: content.outputTranscription.text,
                });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeWsSend(clientWs, {
                    type: 'audio',
                    data: part.inlineData.data,
                  });
                }
              }
              if (content?.interrupted) {
                safeWsSend(clientWs, { type: 'interrupted' });
              }
              if (content?.turnComplete) {
                safeWsSend(clientWs, { type: 'turnComplete' });
              }
            },
            onerror: (event: ErrorEvent) => {
              console.error('[/ws/live-voice] Gemini Live error:', event?.message || event);
              safeWsSend(clientWs, {
                type: 'error',
                message:
                  event?.message ||
                  'Live voice session encountered an error. Please reconnect.',
              });
            },
            onclose: (event: CloseEvent) => {
              if (!closed) {
                safeWsSend(clientWs, {
                  type: 'closed',
                  reason: event?.reason || 'Live voice session ended.',
                });
              }
            },
          },
        });
      } else if (pathname === '/ws/live-transcribe') {
        const rawLangs = Array.isArray(msg.languageCodes)
          ? msg.languageCodes.filter(
              (c): c is string => typeof c === 'string' && c.trim().length > 0
            )
          : [];

        sessionPromise = liveAi.live.connect({
          model: LIVE_TRANSCRIBE_MODEL,
          config: {
            responseModalities: [Modality.TEXT],
            inputAudioTranscription: {
              languageCodes: rawLangs,
            },
          },
          callbacks: {
            onopen: () => {
              safeWsSend(clientWs, {
                type: 'ready',
                mode: 'transcribe',
                model: LIVE_TRANSCRIBE_MODEL,
              });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent as
                | (LiveServerMessage['serverContent'] & {
                    interimInputTranscription?: { text?: string };
                  })
                | undefined;
              if (content?.interimInputTranscription?.text) {
                safeWsSend(clientWs, {
                  type: 'interimTranscript',
                  text: content.interimInputTranscription.text,
                });
              }
              if (content?.inputTranscription?.text) {
                safeWsSend(clientWs, {
                  type: 'transcript',
                  text: content.inputTranscription.text,
                });
              }
            },
            onerror: (event: ErrorEvent) => {
              console.error('[/ws/live-transcribe] Gemini Live error:', event?.message || event);
              safeWsSend(clientWs, {
                type: 'error',
                message:
                  event?.message ||
                  'Live transcription session encountered an error.',
              });
            },
            onclose: (event: CloseEvent) => {
              if (!closed) {
                safeWsSend(clientWs, {
                  type: 'closed',
                  reason: event?.reason || 'Live transcription session ended.',
                });
              }
            },
          },
        });
      } else if (pathname === '/ws/live-translate') {
        const targetLanguageCode =
          typeof msg.targetLanguageCode === 'string' &&
          /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,4})?$/.test(msg.targetLanguageCode.trim())
            ? msg.targetLanguageCode.trim()
            : 'hi';
        const voiceName =
          typeof msg.voiceName === 'string' &&
          ALLOWED_PRESET_VOICES.has(msg.voiceName)
            ? msg.voiceName
            : undefined;

        const translateConfig = {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          translationConfig: {
            targetLanguageCode,
            echoTargetLanguage: false,
          },
          ...(voiceName
            ? {
                speechConfig: {
                  voiceConfig: { prebuiltVoiceConfig: { voiceName } },
                },
              }
            : {}),
        };

        sessionPromise = liveAi.live.connect({
          model: LIVE_TRANSLATE_MODEL,
          config: translateConfig as Parameters<
            GoogleGenAI['live']['connect']
          >[0]['config'],
          callbacks: {
            onopen: () => {
              safeWsSend(clientWs, {
                type: 'ready',
                mode: 'translate',
                model: LIVE_TRANSLATE_MODEL,
                targetLanguageCode,
              });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                safeWsSend(clientWs, {
                  type: 'inputTranscript',
                  text: content.inputTranscription.text,
                });
              }
              if (content?.outputTranscription?.text) {
                safeWsSend(clientWs, {
                  type: 'outputTranscript',
                  text: content.outputTranscription.text,
                });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeWsSend(clientWs, {
                    type: 'audio',
                    data: part.inlineData.data,
                  });
                }
              }
              if (content?.interrupted) {
                safeWsSend(clientWs, { type: 'interrupted' });
              }
              if (content?.turnComplete) {
                safeWsSend(clientWs, { type: 'turnComplete' });
              }
            },
            onerror: (event: ErrorEvent) => {
              console.error('[/ws/live-translate] Gemini Live error:', event?.message || event);
              safeWsSend(clientWs, {
                type: 'error',
                message:
                  event?.message ||
                  'Live translation session encountered an error.',
              });
            },
            onclose: (event: CloseEvent) => {
              if (!closed) {
                safeWsSend(clientWs, {
                  type: 'closed',
                  reason: event?.reason || 'Live translation session ended.',
                });
              }
            },
          },
        });
      }

      if (sessionPromise) {
        sessionPromise
          .then((session) => {
            if (closed) {
              session.close();
              return;
            }
            activeSession = session;
          })
          .catch((err: unknown) => {
            console.error(`[${pathname}] Connect error:`, err);
            const formatted = formatApiErrorMessage(err);
            safeWsSend(clientWs, {
              type: 'error',
              message: formatted.message,
            });
            clientWs.close();
          });
      }
      return;
    }

    if (msg.type === 'audio' && typeof msg.data === 'string' && sessionPromise) {
      const audioBase64 = msg.data;
      sessionPromise
        .then((session) => {
          if (closed) return;
          session.sendRealtimeInput({
            audio: { data: audioBase64, mimeType: 'audio/pcm;rate=16000' },
          });
        })
        .catch(() => {});
      return;
    }

    if (
      msg.type === 'text' &&
      typeof msg.text === 'string' &&
      pathname === '/ws/live-voice' &&
      sessionPromise
    ) {
      const text = msg.text.trim();
      if (!text) return;
      sessionPromise
        .then((session) => {
          if (closed) return;
          session.sendRealtimeInput({ text });
        })
        .catch(() => {});
      return;
    }

    if (
      msg.type === 'contextUpdate' &&
      pathname === '/ws/live-voice' &&
      sessionPromise
    ) {
      const updatePayload = msg as unknown as LiveNpcStartPayload;
      sessionPromise
        .then((session) => {
          if (closed) return;
          session.sendContextUpdate({
            systemInstruction: buildLiveNpcSystemInstruction(updatePayload),
          });
        })
        .catch(() => {});
    }
  });
}

async function startServer() {
  const app = express();

  app.post(
    '/api/audio/transcribe',
    express.json({ limit: '25mb' }),
    async (req, res) => {
      try {
        const body = req.body as { data?: string; mimeType?: string };
        if (
          !body ||
          typeof body.data !== 'string' ||
          body.data.trim().length === 0 ||
          typeof body.mimeType !== 'string' ||
          !(
            body.mimeType.startsWith('audio/') ||
            body.mimeType === 'video/webm'
          )
        ) {
          res.status(400).json({
            error: 'Provide valid base64 audio data and an audio MIME type.',
          });
          return;
        }

        const ai = getAiClient();
        const response = await ai.models.generateContent({
          model: FILE_TRANSCRIBE_MODEL,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: body.mimeType,
                  data: body.data,
                },
              },
              {
                text: 'Transcribe this audio accurately in its original spoken language. Return only the clean transcription text.',
              },
            ],
          },
        });

        const transcript = (response.text ?? '').trim();
        res.json({ transcript });
      } catch (error) {
        const err = error as { status?: number; message?: string };
        console.error('[/api/audio/transcribe] Error:', err?.status, err?.message || err);
        const formatted = formatApiErrorMessage(error);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      models: MODEL_CANDIDATES,
      liveModels: {
        voice: LIVE_VOICE_MODEL,
        transcribeLive: LIVE_TRANSCRIBE_MODEL,
        transcribeFile: FILE_TRANSCRIBE_MODEL,
        translate: LIVE_TRANSLATE_MODEL,
      },
    });
  });

  app.post('/api/npc/chat', async (req, res) => {
    try {
      const body = req.body as Partial<NpcChatRequest>;
      if (
        !body ||
        !body.npcId ||
        !(body.npcId in NPC_SYSTEM_BLUEPRINTS) ||
        typeof body.playerMessage !== 'string' ||
        body.playerMessage.trim().length === 0
      ) {
        res.status(400).json({
          error: 'Invalid request payload. Provide a valid npcId and non-empty playerMessage.',
        });
        return;
      }

      const sanitizedReq: NpcChatRequest = {
        npcId: body.npcId as NpcId,
        playerMessage: body.playerMessage.trim().slice(0, 1200),
        world: {
          formattedTime: body.world?.formattedTime || '01:45 AM',
          weather: body.world?.weather || 'Heavy Neon Rain',
          cityEvent: body.world?.cityEvent || 'Downtown Bank Heist in Progress',
          dayNightPhase:
            typeof body.world?.dayNightPhase === 'string'
              ? body.world.dayNightPhase.slice(0, 40)
              : undefined,
        },
        currentTrust: clamp(Number(body.currentTrust ?? 30), 0, 100),
        currentEmotion: VALID_EMOTIONS.includes(body.currentEmotion as NpcEmotion)
          ? (body.currentEmotion as NpcEmotion)
          : 'Neutral',
        secretUnlocked: Boolean(body.secretUnlocked),
        memories: Array.isArray(body.memories)
          ? body.memories.filter((m): m is string => typeof m === 'string').slice(-20)
          : [],
        recentHistory: Array.isArray(body.recentHistory)
          ? body.recentHistory
              .filter(
                (h): h is { sender: 'player' | 'npc'; text: string } =>
                  (h?.sender === 'player' || h?.sender === 'npc') &&
                  typeof h?.text === 'string'
              )
              .slice(-12)
          : [],
        knownClues: Array.isArray(body.knownClues) ? body.knownClues.slice(-10) : [],
        streetRumors: Array.isArray(body.streetRumors)
          ? body.streetRumors
              .filter((r): r is string => typeof r === 'string')
              .slice(-6)
          : [],
        playerVehicleName:
          typeof body.playerVehicleName === 'string'
            ? body.playerVehicleName.slice(0, 60)
            : null,
        worldEffects: body.worldEffects,
        activeGoal:
          typeof body.activeGoal === 'string'
            ? body.activeGoal.slice(0, 180)
            : undefined,
        cityReputation: clamp(Number(body.cityReputation ?? 0), -100, 100),
        playerClaimsAcrossCity: Array.isArray(body.playerClaimsAcrossCity)
          ? body.playerClaimsAcrossCity
              .filter(
                (c): c is { toldToNpcName: string; claim: string; cityTime: string } =>
                  typeof c?.toldToNpcName === 'string' &&
                  typeof c?.claim === 'string'
              )
              .slice(-8)
          : [],
        recentObservations: Array.isArray(body.recentObservations)
          ? body.recentObservations
              .filter((o): o is string => typeof o === 'string')
              .slice(-6)
          : [],
        recentBanter: Array.isArray(body.recentBanter)
          ? body.recentBanter
              .filter((b): b is string => typeof b === 'string')
              .slice(-4)
          : [],
        activeSideQuests: Array.isArray(body.activeSideQuests)
          ? body.activeSideQuests.slice(-4)
          : [],
      };

      const result = await generateNpcTurnWithRetry(sanitizedReq);
      res.json(result);
    } catch (error) {
      const err = error as { status?: number; message?: string };
      console.error('[/api/npc/chat] Error:', err?.status, err?.message || err);
      const formatted = formatApiErrorMessage(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/npc/extract-voice-memory', async (req, res) => {
    try {
      const body = req.body as Partial<VoiceMemoryExtractRequest>;
      if (
        !body ||
        !body.npcId ||
        !(body.npcId in NPC_SYSTEM_BLUEPRINTS) ||
        (typeof body.playerText !== 'string' && typeof body.npcText !== 'string')
      ) {
        res.status(400).json({ error: 'Invalid voice memory extraction request.' });
        return;
      }

      const npcId = body.npcId as NpcId;
      const bp = NPC_SYSTEM_BLUEPRINTS[npcId];
      const ai = getAiClient();
      const modelsToTry = getOrderedModels();
      const existingMemories = Array.isArray(body.memories)
        ? body.memories.filter((m): m is string => typeof m === 'string').slice(-15)
        : [];

      const prompt = [
        `You are analyzing a completed LIVE VOICE dialogue turn between the Player and ${bp.name} (${bp.role}) in Hack City.`,
        `NPC Persona & Secret: ${bp.secretRules}`,
        `World Context: ${body.world?.formattedTime || '01:45 AM'}, ${body.world?.weather || 'Heavy Neon Rain'}, ${body.world?.cityEvent || 'Downtown Bank Heist in Progress'}`,
        `Current Trust: ${clamp(Number(body.currentTrust ?? 30), 0, 100)}%, Current Emotion: ${body.currentEmotion || 'Neutral'}, Secret Already Unlocked: ${body.secretUnlocked ? 'YES' : 'NO'}`,
        `Existing Memories: ${existingMemories.length > 0 ? existingMemories.join(' | ') : 'None'}`,
        '',
        `Player said aloud: "${(body.playerText || '').slice(0, 600)}"`,
        `${bp.name} replied aloud: "${(body.npcText || '').slice(0, 800)}"`,
        '',
        'Extract the resulting NPC emotion, integer trustChange (-10 to +15), at most ONE genuinely new 1-sentence memory fact (or null), any major heist clue explicitly revealed by the NPC (or null), secretRevealed boolean, optional worldAction (marco: "tune_banshee", elena: "espresso_boost", marcus: "pier9_sting", or null), and optional street rumorSpread if strongly impressed/angered (or null).',
      ].join('\n');

      const schema = {
        type: Type.OBJECT,
        properties: {
          emotion: { type: Type.STRING, enum: VALID_EMOTIONS },
          trustChange: { type: Type.INTEGER },
          newMemoryFact: { type: Type.STRING, nullable: true },
          discoveredClue: {
            type: Type.OBJECT,
            nullable: true,
            properties: {
              title: { type: Type.STRING },
              detail: { type: Type.STRING },
            },
            required: ['title', 'detail'],
          },
          secretRevealed: { type: Type.BOOLEAN },
          worldAction: {
            type: Type.STRING,
            nullable: true,
            enum: ['tune_banshee', 'espresso_boost', 'pier9_sting'],
          },
          rumorSpread: { type: Type.STRING, nullable: true },
        },
        required: [
          'emotion',
          'trustChange',
          'newMemoryFact',
          'discoveredClue',
          'secretRevealed',
          'worldAction',
          'rumorSpread',
        ],
      };

      const allowedActionByNpc: Record<NpcId, NpcWorldAction> = {
        marco: 'tune_banshee',
        elena: 'espresso_boost',
        marcus: 'pier9_sting',
      };

      let lastErr: unknown;
      for (const model of modelsToTry) {
        try {
          const response = await ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              ...(model === 'gemini-4-hydrogen'
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              responseMimeType: 'application/json',
              responseSchema: schema,
            },
          });
          const parsed = JSON.parse(
            (response.text ?? '{}').trim()
          ) as Partial<VoiceMemoryExtractResponse>;

          const emotion: NpcEmotion = VALID_EMOTIONS.includes(
            parsed.emotion as NpcEmotion
          )
            ? (parsed.emotion as NpcEmotion)
            : (body.currentEmotion as NpcEmotion) || 'Neutral';
          const trustChange = clamp(
            Math.round(Number(parsed.trustChange ?? 0)),
            -10,
            15
          );
          const newMemoryFact =
            typeof parsed.newMemoryFact === 'string' &&
            parsed.newMemoryFact.trim().length > 0 &&
            parsed.newMemoryFact.trim().toLowerCase() !== 'null'
              ? parsed.newMemoryFact.trim()
              : null;
          const discoveredClue =
            parsed.discoveredClue &&
            typeof parsed.discoveredClue.title === 'string' &&
            typeof parsed.discoveredClue.detail === 'string' &&
            parsed.discoveredClue.title.trim().length > 0
              ? {
                  title: parsed.discoveredClue.title.trim(),
                  detail: parsed.discoveredClue.detail.trim(),
                }
              : null;
          const worldAction: NpcWorldAction =
            parsed.worldAction === allowedActionByNpc[npcId]
              ? parsed.worldAction
              : null;
          const rumorSpread =
            typeof parsed.rumorSpread === 'string' &&
            parsed.rumorSpread.trim().length > 0 &&
            parsed.rumorSpread.trim().toLowerCase() !== 'null'
              ? parsed.rumorSpread.trim()
              : null;

          const out: VoiceMemoryExtractResponse = {
            emotion,
            trustChange,
            newMemoryFact,
            discoveredClue,
            secretRevealed: Boolean(parsed.secretRevealed) || Boolean(discoveredClue),
            worldAction,
            rumorSpread,
          };
          res.json(out);
          return;
        } catch (err) {
          lastErr = err;
          const status = (err as { status?: number })?.status;
          if (status === 429 && isDailyQuotaExhausted(err)) {
            modelQuotaCooldownUntil.set(model, Date.now() + 5 * 60 * 1000);
          }
        }
      }
      throw lastErr;
    } catch (error) {
      const formatted = formatApiErrorMessage(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/npc/autonomous-banter', async (req, res) => {
    try {
      const body = req.body as Partial<AutonomousBanterRequest>;
      if (
        !body ||
        !body.fromNpcId ||
        !body.toNpcId ||
        body.fromNpcId === body.toNpcId ||
        !(body.fromNpcId in NPC_SYSTEM_BLUEPRINTS) ||
        !(body.toNpcId in NPC_SYSTEM_BLUEPRINTS)
      ) {
        res.status(400).json({ error: 'Invalid autonomous banter request.' });
        return;
      }

      const bpA = NPC_SYSTEM_BLUEPRINTS[body.fromNpcId as NpcId];
      const bpB = NPC_SYSTEM_BLUEPRINTS[body.toNpcId as NpcId];
      const ai = getAiClient();
      const modelsToTry = getOrderedModels();

      const prompt = [
        `Generate a brief, gritty, in-character 2-line off-screen radio/street exchange between two Hack City NPCs:`,
        `- Speaker A: ${bpA.name} (${bpA.role} at ${bpA.location}, trusts player ${clamp(Number(body.fromTrust ?? 30), 0, 100)}%)`,
        `- Speaker B: ${bpB.name} (${bpB.role} at ${bpB.location}, trusts player ${clamp(Number(body.toTrust ?? 30), 0, 100)}%)`,
        `- World: ${body.world?.formattedTime || '01:45 AM'} (${body.world?.dayNightPhase || 'Deep Midnight'}), ${body.world?.weather || 'Heavy Neon Rain'}, ${body.world?.cityEvent || 'Downtown Bank Heist in Progress'}`,
        `- Player City Reputation: ${clamp(Number(body.cityReputation ?? 0), -100, 100)}`,
        `- Recent Street Rumors: ${Array.isArray(body.recentRumors) && body.recentRumors.length > 0 ? body.recentRumors.join(' | ') : 'None yet'}`,
        `- Recent Player Sightings: ${Array.isArray(body.recentObservations) && body.recentObservations.length > 0 ? body.recentObservations.join(' | ') : 'Player roaming the neon streets'}`,
        `- Uncovered Clues: ${Array.isArray(body.knownClues) && body.knownClues.length > 0 ? body.knownClues.join(' | ') : 'None yet'}`,
        '',
        'Write one punchy line for Speaker A (max 16 words) and one punchy reply for Speaker B (max 16 words) reacting to the player, rumors, or tonight\'s heist. Keep it vivid and authentic.',
      ].join('\n');

      const schema = {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING, description: 'Short 3-5 word topic label.' },
          lineA: { type: Type.STRING, description: 'Punchy spoken line by Speaker A.' },
          lineB: { type: Type.STRING, description: 'Punchy spoken reply by Speaker B.' },
        },
        required: ['topic', 'lineA', 'lineB'],
      };

      let lastErr: unknown;
      for (const model of modelsToTry) {
        try {
          const response = await ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              ...(model === 'gemini-4-hydrogen'
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              responseMimeType: 'application/json',
              responseSchema: schema,
            },
          });
          const parsed = JSON.parse(
            (response.text ?? '{}').trim()
          ) as Partial<AutonomousBanterResponse>;
          const out: AutonomousBanterResponse = {
            topic:
              typeof parsed.topic === 'string' && parsed.topic.trim()
                ? parsed.topic.trim().slice(0, 60)
                : 'Street Chatter',
            lineA:
              typeof parsed.lineA === 'string' && parsed.lineA.trim()
                ? parsed.lineA.trim().slice(0, 150)
                : 'Keep your head down tonight.',
            lineB:
              typeof parsed.lineB === 'string' && parsed.lineB.trim()
                ? parsed.lineB.trim().slice(0, 150)
                : 'Way ahead of you.',
          };
          res.json(out);
          return;
        } catch (err) {
          lastErr = err;
          const status = (err as { status?: number })?.status;
          if (status === 429 && isDailyQuotaExhausted(err)) {
            modelQuotaCooldownUntil.set(model, Date.now() + 5 * 60 * 1000);
          }
        }
      }
      throw lastErr;
    } catch (error) {
      const formatted = formatApiErrorMessage(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const livePaths = new Set([
    '/ws/live-voice',
    '/ws/live-transcribe',
    '/ws/live-translate',
  ]);

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (livePaths.has(pathname)) {
      wss.handleUpgrade(request, socket, head, (ws) => {
        handleLiveWebSocket(pathname, ws);
      });
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Hack City NPC server running at http://localhost:${PORT}`);
  });
}

startServer();

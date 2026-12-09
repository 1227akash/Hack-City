import type {
  CityEventOption,
  NpcEmotion,
  NpcId,
  NpcProfile,
  SharedClue,
  SimulationState,
  WeatherOption,
  WorldState,
} from '../types/simulation';

export const WEATHER_OPTIONS: WeatherOption[] = [
  'Heavy Neon Rain',
  'Clear Night',
  'Heatwave',
];

export const CITY_EVENT_OPTIONS: CityEventOption[] = [
  'Downtown Bank Heist in Progress',
  'Police Checkpoint Lockdown',
  'Quiet Night',
];

export const NPC_PROFILES: Record<NpcId, NpcProfile> = {
  marco: {
    id: 'marco',
    name: 'Vikram "Wrench" Malhotra',
    shortName: 'Vikram Malhotra',
    role: 'Street Mechanic',
    location: 'Neon Docks Garage',
    districtTag: 'Harbor Sector 4',
    portraitUrl: '/src/assets/images/npc_marco_vance_1796629071526.jpg',
    sceneUrl: '/src/assets/images/scene_neon_docks_garage_1796629075148.jpg',
    accent: 'cyan',
    initialTrust: 25,
    initialEmotion: 'Suspicious',
    secretTitle: 'Getaway Vehicle & Supplier',
    secretHint: 'Reach 70%+ Trust or speak respectfully about cars & keep cops out of it.',
    voice: {
      pitch: 0.72,
      rate: 0.94,
      label: 'Low / Gruff',
      preferredGender: 'male',
    },
    openingLine:
      "Garage is closed, pal. Unless you're dragging a blown twin-turbo through that rain, keep walking—I don't talk to strangers when sirens are screaming downtown.",
    traits: ['Cynical', 'Car slang', 'Hates cops'],
  },
  elena: {
    id: 'elena',
    name: 'Ananya Sharma',
    shortName: 'Ananya Sharma',
    role: 'Night-Shift Barista',
    location: 'Midnight Synth Café',
    districtTag: 'Palm Strip East',
    portraitUrl: '/src/assets/images/npc_elena_rostova_1796629073072.jpg',
    sceneUrl: '/src/assets/images/scene_midnight_synth_cafe_1796629075305.jpg',
    accent: 'amber',
    initialTrust: 50,
    initialEmotion: 'Friendly',
    secretTitle: 'Café Stakeout & Radio Frequency',
    secretHint: 'Be warm and friendly—Ananya noticed an undercover cop and overheard a frequency.',
    voice: {
      pitch: 1.18,
      rate: 1.03,
      label: 'Clear / High',
      preferredGender: 'female',
    },
    openingLine:
      "Hey—come in out of the night, espresso machine's still hot. Wild evening out there, right? You wouldn't believe who was sitting in my corner booth twenty minutes ago.",
    traits: ['Observant', 'Warm', 'Gossipy'],
  },
  marcus: {
    id: 'marcus',
    name: 'Inspector Arjun Deshmukh',
    shortName: 'Arjun Deshmukh',
    role: 'Undercover Officer',
    location: 'Rooftop Overlook',
    districtTag: 'Downtown Financial',
    portraitUrl: '/src/assets/images/npc_marcus_cole_1796629074598.jpg',
    sceneUrl: '/src/assets/images/scene_rooftop_overlook_1796629077165.jpg',
    accent: 'magenta',
    initialTrust: 30,
    initialEmotion: 'Suspicious',
    secretTitle: 'Heist Driver Extraction Lead',
    secretHint: 'Bring verifiable clues from Vikram or Ananya to earn credibility.',
    voice: {
      pitch: 0.92,
      rate: 0.96,
      label: 'Steady / Noir',
      preferredGender: 'male',
    },
    openingLine:
      "Few people climb twelve flights to a wet rooftop at this hour unless they're running from something—or selling something. Let's hear which one you are.",
    traits: ['Analytical', 'Paranoid', 'Noir tone'],
  },
};

export const NPC_ORDER: NpcId[] = ['marco', 'elena', 'marcus'];

export const DEFAULT_NPC_GOALS: Record<NpcId, string> = {
  marco:
    'Keep VCPD heat away from Neon Docks Garage while protecting street-racing clients.',
  elena:
    'Keep Midnight Synth Café regulars safe while quietly piecing together late-night gossip.',
  marcus:
    'Identify the dirty insider leaking patrol routes and bust the Pier 9 getaway crew.',
};

export const QUEST_LANDMARKS: Record<
  import('../types/simulation').QuestLandmarkId,
  { label: string; x: number; y: number }
> = {
  downtown_bank: { label: 'Downtown Bank Plaza', x: 350, y: 245 },
  neon_garage: { label: 'Neon Docks Garage', x: 465, y: 1110 },
  midnight_cafe: { label: 'Midnight Synth Café', x: 1525, y: 748 },
  rooftop_overlook: { label: 'Rooftop Overlook', x: 1070, y: 270 },
  pier9: { label: 'Harbor Pier 9', x: 420, y: 1320 },
  marina_lounge: { label: 'Marina Lounge', x: 895, y: 1195 },
};

export const EMOTION_STYLES: Record<
  NpcEmotion,
  {
    textClass: string;
    bgClass: string;
    borderClass: string;
    symbol: string;
  }
> = {
  Neutral: {
    textClass: 'text-slate-300',
    bgClass: 'bg-slate-800/80',
    borderClass: 'border-slate-600/50',
    symbol: '—',
  },
  Friendly: {
    textClass: 'text-emerald-300',
    bgClass: 'bg-emerald-950/70',
    borderClass: 'border-emerald-500/40',
    symbol: '✦',
  },
  Suspicious: {
    textClass: 'text-amber-300',
    bgClass: 'bg-amber-950/70',
    borderClass: 'border-amber-500/40',
    symbol: '▲',
  },
  Angry: {
    textClass: 'text-rose-300',
    bgClass: 'bg-rose-950/75',
    borderClass: 'border-rose-500/45',
    symbol: '!',
  },
  Panicked: {
    textClass: 'text-fuchsia-300',
    bgClass: 'bg-fuchsia-950/75',
    borderClass: 'border-fuchsia-500/45',
    symbol: '⚡',
  },
};

export function formatCityTime(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${period}`;
}

export function createInitialSimulationState(): SimulationState {
  const initialWorld: WorldState = {
    clockMinutes: 105, // 01:45 AM
    clockRunning: true,
    weather: 'Heavy Neon Rain',
    cityEvent: 'Downtown Bank Heist in Progress',
  };
  const cityTime = formatCityTime(initialWorld.clockMinutes);
  const now = Date.now();

  return {
    world: initialWorld,
    activeNpcId: 'marco',
    clues: [],
    npcs: {
      marco: {
        id: 'marco',
        trust: NPC_PROFILES.marco.initialTrust,
        emotion: NPC_PROFILES.marco.initialEmotion,
        memories: [],
        secretUnlocked: false,
        lastTrustDelta: null,
        messages: [
          {
            id: 'init-marco',
            sender: 'npc',
            text: NPC_PROFILES.marco.openingLine,
            cityTime,
            createdAt: now,
            emotion: NPC_PROFILES.marco.initialEmotion,
          },
        ],
      },
      elena: {
        id: 'elena',
        trust: NPC_PROFILES.elena.initialTrust,
        emotion: NPC_PROFILES.elena.initialEmotion,
        memories: [],
        secretUnlocked: false,
        lastTrustDelta: null,
        messages: [
          {
            id: 'init-elena',
            sender: 'npc',
            text: NPC_PROFILES.elena.openingLine,
            cityTime,
            createdAt: now,
            emotion: NPC_PROFILES.elena.initialEmotion,
          },
        ],
      },
      marcus: {
        id: 'marcus',
        trust: NPC_PROFILES.marcus.initialTrust,
        emotion: NPC_PROFILES.marcus.initialEmotion,
        memories: [],
        secretUnlocked: false,
        lastTrustDelta: null,
        messages: [
          {
            id: 'init-marcus',
            sender: 'npc',
            text: NPC_PROFILES.marcus.openingLine,
            cityTime,
            createdAt: now,
            emotion: NPC_PROFILES.marcus.initialEmotion,
          },
        ],
      },
    },
  };
}

export function getContextualQuickPrompts(
  npcId: NpcId,
  trust: number,
  secretUnlocked: boolean,
  clues: SharedClue[]
): string[] {
  const hasMarcoClue = clues.some((c) => c.sourceNpcId === 'marco');
  const hasElenaClue = clues.some((c) => c.sourceNpcId === 'elena');

  if (npcId === 'marco') {
    const prompts: string[] = [];
    if (hasElenaClue) {
      prompts.push(
        "Heads up—an undercover cop at Ananya's café is scanning 154.82 MHz for a coupe headed to the docks."
      );
    }
    if (trust < 70 && !secretUnlocked) {
      prompts.push(
        "Clean build on that '86 muscle coupe—no badges here, I just respect real wrench work."
      );
      prompts.push(
        "I'm not with VCPD. Heard a heavy-horsepower getaway rig rolled out of the docks tonight—who paid for the tune?"
      );
    } else {
      prompts.push(
        'Where did Viper Rohan say the driver was taking the Turbo Banshee after the bank hit?'
      );
    }
    prompts.push("Rough night with the weather—are the harbor roads still clear?");
    return prompts.slice(0, 3);
  }

  if (npcId === 'elena') {
    const prompts: string[] = [];
    if (!secretUnlocked) {
      prompts.push(
        "Double espresso, please—you look like you've had a long shift. Who was in that corner booth?"
      );
      prompts.push(
        "I'm just a friendly night owl trying to stay out of trouble. Did that stranger leave a clue or radio chatter?"
      );
    } else {
      prompts.push(
        'Did that trench-coat inspector mention which pier or street the getaway car was heading for?'
      );
    }
    if (hasMarcoClue) {
      prompts.push(
        'Have you seen a guy called Viper Rohan Khanna come through here tonight?'
      );
    } else {
      prompts.push(
        'Does Vikram from the Neon Docks Garage stop by here late at night?'
      );
    }
    return prompts.slice(0, 3);
  }

  // Inspector Arjun Deshmukh
  const prompts: string[] = [];
  if (hasMarcoClue) {
    prompts.push(
      'I got a solid lead from the docks: "Viper" Rohan Khanna tuned a matte-black 1986 Turbo Banshee heading for Harbor Pier 9.'
    );
  }
  if (hasElenaClue) {
    prompts.push(
      'I know you staked out the Midnight Synth Café on tactical frequency 154.82 MHz—I am here to share intel, not burn your cover.'
    );
  }
  if (!hasMarcoClue && !hasElenaClue) {
    prompts.push(
      "Relax, Inspector—I'm not on the heist crew. Tell me what you're tracking tonight and maybe I can check the docks."
    );
    prompts.push(
      'Police sirens are all over downtown. You waiting on the getaway driver from up here?'
    );
  }
  if (prompts.length < 3) {
    prompts.push(
      'If I help track down the getaway driver, what happens at Harbor Pier 9?'
    );
  }
  return prompts.slice(0, 3);
}

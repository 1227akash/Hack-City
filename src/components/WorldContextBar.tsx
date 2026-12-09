import {
  Brain,
  Clock,
  CloudRain,
  FastForward,
  Flame,
  Menu,
  MessageSquare,
  Moon,
  Pause,
  Play,
  Radio,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  CITY_EVENT_OPTIONS,
  WEATHER_OPTIONS,
  formatCityTime,
} from '../data/npcs';
import type {
  CityEventOption,
  WeatherOption,
  WorldState,
} from '../types/simulation';
import type { RightDockTab } from './RightSideDock';

interface WorldContextBarProps {
  world: WorldState;
  dockOpen: boolean;
  dockTab: RightDockTab;
  totalMemories: number;
  totalClues: number;
  onSelectDockTab: (tab: RightDockTab) => void;
  onToggleClock: () => void;
  onStepClock: () => void;
  onChangeWeather: (weather: WeatherOption) => void;
  onChangeCityEvent: (event: CityEventOption) => void;
  onToggleMobileSidebar: () => void;
}

export function WorldContextBar({
  world,
  dockOpen,
  dockTab,
  totalMemories,
  totalClues,
  onSelectDockTab,
  onToggleClock,
  onStepClock,
  onChangeWeather,
  onChangeCityEvent,
  onToggleMobileSidebar,
}: WorldContextBarProps) {
  const formattedTime = formatCityTime(world.clockMinutes);

  const WeatherIcon =
    world.weather === 'Heavy Neon Rain'
      ? CloudRain
      : world.weather === 'Heatwave'
        ? Flame
        : Moon;

  const EventIcon =
    world.cityEvent === 'Downtown Bank Heist in Progress'
      ? ShieldAlert
      : world.cityEvent === 'Police Checkpoint Lockdown'
        ? Radio
        : Sparkles;

  return (
    <header className="shrink-0 h-16 px-4 lg:px-6 bg-[#100D20] border-b border-slate-400/15 flex items-center justify-between gap-4 z-30">
      {/* Zone 1: Brand Wordmark + Mobile Menu Trigger */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onToggleMobileSidebar}
          aria-label="Open city locations sidebar"
          className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-baseline gap-2.5 whitespace-nowrap shrink-0">
          <h1 className="font-display text-xl font-bold tracking-tight bg-gradient-to-r from-cyan-300 via-fuchsia-300 to-amber-200 bg-clip-text text-transparent">
            Hack City
          </h1>
          <span className="hidden sm:inline text-xs text-slate-400 font-normal">
            AI-Powered NPC System
          </span>
        </div>
      </div>

      {/* Zone 2: Live Global World Controls */}
      <div className="flex items-center gap-2.5 sm:gap-3 overflow-x-auto no-scrollbar py-1">
        {/* Live City Clock */}
        <div className="flex items-center gap-1.5 bg-[#17132B] border border-slate-400/15 rounded-lg px-2.5 py-1.5 shrink-0">
          <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="font-mono text-xs sm:text-sm font-medium text-slate-100 tabular-nums whitespace-nowrap">
            {formattedTime}
          </span>
          <div className="h-3.5 w-px bg-slate-400/20 mx-0.5" />
          <button
            type="button"
            onClick={onToggleClock}
            title={world.clockRunning ? 'Pause world clock' : 'Resume world clock'}
            aria-label={world.clockRunning ? 'Pause world clock' : 'Resume world clock'}
            className="p-1 rounded text-slate-300 hover:text-cyan-300 hover:bg-white/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {world.clockRunning ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onStepClock}
            title="Advance time by 15 minutes"
            aria-label="Advance time by 15 minutes"
            className="p-1 rounded text-slate-300 hover:text-cyan-300 hover:bg-white/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <FastForward className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Weather Dropdown */}
        <label className="flex items-center gap-2 bg-[#17132B] border border-slate-400/15 hover:border-cyan-400/40 rounded-lg px-2.5 py-1.5 transition-colors shrink-0">
          <WeatherIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="sr-only">City Weather</span>
          <select
            value={world.weather}
            onChange={(e) => onChangeWeather(e.target.value as WeatherOption)}
            aria-label="City Weather"
            className="bg-transparent text-xs sm:text-sm text-slate-100 font-medium focus:outline-none cursor-pointer pr-1"
          >
            {WEATHER_OPTIONS.map((option) => (
              <option
                key={option}
                value={option}
                className="bg-[#17132B] text-slate-100"
              >
                {option}
              </option>
            ))}
          </select>
        </label>

        {/* Active City Event Dropdown */}
        <label
          className={`flex items-center gap-2 bg-[#17132B] border rounded-lg px-2.5 py-1.5 transition-colors shrink-0 ${
            world.cityEvent === 'Downtown Bank Heist in Progress'
              ? 'border-fuchsia-500/45 hover:border-fuchsia-400/70'
              : world.cityEvent === 'Police Checkpoint Lockdown'
                ? 'border-amber-500/45 hover:border-amber-400/70'
                : 'border-slate-400/15 hover:border-cyan-400/40'
          }`}
        >
          <EventIcon
            className={`w-3.5 h-3.5 shrink-0 ${
              world.cityEvent === 'Downtown Bank Heist in Progress'
                ? 'text-fuchsia-400'
                : world.cityEvent === 'Police Checkpoint Lockdown'
                  ? 'text-amber-400'
                  : 'text-slate-400'
            }`}
          />
          <span className="sr-only">Active City Event</span>
          <select
            value={world.cityEvent}
            onChange={(e) => onChangeCityEvent(e.target.value as CityEventOption)}
            aria-label="Active City Event"
            className="bg-transparent text-xs sm:text-sm text-slate-100 font-medium focus:outline-none cursor-pointer pr-1 max-w-[165px] sm:max-w-[240px] truncate"
          >
            {CITY_EVENT_OPTIONS.map((option) => (
              <option
                key={option}
                value={option}
                className="bg-[#17132B] text-slate-100"
              >
                {option}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Zone 3: Compact Right Panel Toggles */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onSelectDockTab('chat')}
          aria-pressed={dockOpen && dockTab === 'chat'}
          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            dockOpen && dockTab === 'chat'
              ? 'bg-cyan-500 text-slate-950 font-semibold'
              : 'bg-[#17132B] text-slate-200 border border-slate-400/20 hover:border-cyan-400/40 hover:text-white'
          }`}
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Chat</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectDockTab('live')}
          aria-pressed={dockOpen && dockTab === 'live'}
          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400 ${
            dockOpen && dockTab === 'live'
              ? 'bg-fuchsia-500 text-slate-950 font-semibold'
              : 'bg-[#17132B] text-slate-200 border border-slate-400/20 hover:border-fuchsia-400/50 hover:text-white'
          }`}
        >
          <Radio className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Live Voice</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectDockTab('memory')}
          aria-pressed={dockOpen && (dockTab === 'memory' || dockTab === 'clues')}
          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            dockOpen && (dockTab === 'memory' || dockTab === 'clues')
              ? 'bg-cyan-400/15 text-cyan-200 border border-cyan-400/45'
              : 'bg-[#17132B] text-slate-200 border border-slate-400/20 hover:border-cyan-400/40 hover:text-white'
          }`}
        >
          <Brain className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="hidden xl:inline">Brain</span>
          <span className="font-mono text-xs text-slate-300 tabular-nums">
            {totalMemories}/{totalClues}
          </span>
        </button>
      </div>
    </header>
  );
}

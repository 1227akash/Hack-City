import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  EMOTION_STYLES,
  getContextualQuickPrompts,
} from '../data/npcs';
import type {
  NpcProfile,
  NpcRuntimeState,
  SharedClue,
  SpeechInputLang,
  SpeechLang,
} from '../types/simulation';

interface DialogueHubProps {
  profile: NpcProfile;
  runtime: NpcRuntimeState;
  clues: SharedClue[];
  isSending: boolean;
  apiError: string | null;
  autoSpeak: boolean;
  speechLang: SpeechInputLang;
  isListening: boolean;
  interimTranscript: string;
  speechError: string | null;
  speakingMessageId: string | null;
  onSendMessage: (text: string) => void;
  onRetryLast: () => void;
  onDismissError: () => void;
  onToggleAutoSpeak: () => void;
  onToggleSpeechLang: () => void;
  onToggleListening: () => void;
  onSpeakMessage: (messageId: string, text: string, lang?: SpeechLang) => void;
  onStopSpeaking: () => void;
}

export function DialogueHub({
  profile,
  runtime,
  clues,
  isSending,
  apiError,
  autoSpeak,
  speechLang,
  isListening,
  interimTranscript,
  speechError,
  speakingMessageId,
  onSendMessage,
  onRetryLast,
  onDismissError,
  onToggleAutoSpeak,
  onToggleSpeechLang,
  onToggleListening,
  onSpeakMessage,
  onStopSpeaking,
}: DialogueHubProps) {
  const [input, setInput] = useState('');
  const [sceneFailed, setSceneFailed] = useState(false);
  const [portraitFailed, setPortraitFailed] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSceneFailed(false);
    setPortraitFailed(false);
  }, [profile.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [runtime.messages.length, isSending, profile.id]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput('');
    onSendMessage(trimmed);
  };

  const quickPrompts = getContextualQuickPrompts(
    profile.id,
    runtime.trust,
    runtime.secretUnlocked,
    clues
  );

  const emotionStyle = EMOTION_STYLES[runtime.emotion];

  const trustBarGradient =
    profile.accent === 'cyan'
      ? 'from-cyan-500 to-teal-300'
      : profile.accent === 'amber'
        ? 'from-amber-500 to-yellow-300'
        : 'from-fuchsia-500 to-pink-300';

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0B0917]">
      {/* Compact Active NPC Header Banner */}
      <section className="relative shrink-0 border-b border-slate-400/15 overflow-hidden">
        {!sceneFailed ? (
          <img
            src={profile.sceneUrl}
            alt={profile.location}
            referrerPolicy="no-referrer"
            onError={() => setSceneFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-40"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-r from-[#17132B] via-[#1C1436] to-[#110D24]" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-b from-[#0B0917]/80 via-[#0B0917]/88 to-[#0B0917]/95"
          aria-hidden="true"
        />

        <div className="relative z-10 p-3.5 space-y-2.5">
          <div className="flex items-center gap-3 min-w-0">
            {!portraitFailed ? (
              <img
                src={profile.portraitUrl}
                alt={profile.name}
                referrerPolicy="no-referrer"
                onError={() => setPortraitFailed(true)}
                className="w-11 h-11 rounded-lg object-cover border border-white/20 shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-lg bg-[#17132B] border border-white/20 flex items-center justify-center font-display font-bold text-xs text-slate-200 shrink-0">
                {profile.shortName.slice(0, 2)}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-white truncate">
                  {profile.name}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border shrink-0 ${emotionStyle.bgClass} ${emotionStyle.borderClass} ${emotionStyle.textClass}`}
                >
                  <span aria-hidden="true">{emotionStyle.symbol}</span>
                  <span>{runtime.emotion}</span>
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-300 mt-0.5 truncate">
                <span className="truncate">{profile.role}</span>
                <span aria-hidden="true" className="text-slate-500">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 text-slate-300 truncate">
                  <MapPin className="w-3 h-3 text-cyan-400 shrink-0" />
                  <span className="truncate">{profile.location}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Compact Trust Meter */}
          <div className="bg-[#100D20]/85 border border-slate-400/15 rounded-lg px-2.5 py-1.5">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-slate-300 font-medium">Trust Meter</span>
              <div className="flex items-center gap-1.5 font-mono tabular-nums">
                {runtime.lastTrustDelta !== null && runtime.lastTrustDelta !== 0 && (
                  <span
                    className={`font-semibold ${
                      runtime.lastTrustDelta > 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {runtime.lastTrustDelta > 0
                      ? `+${runtime.lastTrustDelta}`
                      : runtime.lastTrustDelta}
                  </span>
                )}
                <span className="font-semibold text-white">
                  {runtime.trust}%
                </span>
              </div>
            </div>
            <div
              className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden"
              role="progressbar"
              aria-valuenow={runtime.trust}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${profile.name} trust level`}
            >
              <div
                className={`h-full rounded-full bg-gradient-to-r ${trustBarGradient} transition-all duration-300`}
                style={{ width: `${runtime.trust}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Scrollable Compact Chat Transcript */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3">
        {runtime.messages.map((msg) => {
          if (msg.sender === 'system') {
            return (
              <div
                key={msg.id}
                className="flex items-center justify-center py-0.5"
              >
                <span className="text-[11px] text-slate-400 font-mono tabular-nums text-center">
                  {msg.cityTime} · {msg.text}
                </span>
              </div>
            );
          }

          const isPlayer = msg.sender === 'player';
          const isSpeaking = speakingMessageId === msg.id;

          return (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16 }}
              className={`flex ${isPlayer ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[90%] rounded-xl px-3 py-2.5 ${
                  isPlayer
                    ? 'bg-cyan-500/15 border border-cyan-400/35 text-slate-100 rounded-br-xs'
                    : 'bg-[#17132B] border border-slate-400/15 text-slate-100 rounded-bl-xs'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1 text-[11px]">
                  <span
                    className={`font-medium ${
                      isPlayer ? 'text-cyan-300' : 'text-slate-300'
                    }`}
                  >
                    {isPlayer ? 'You' : profile.shortName}
                  </span>
                  <div className="flex items-center gap-1.5 text-slate-400 font-mono text-[10px] tabular-nums">
                    {!isPlayer && msg.trustDelta !== undefined && msg.trustDelta !== 0 && (
                      <span
                        className={
                          msg.trustDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
                        }
                      >
                        {msg.trustDelta > 0
                          ? `+${msg.trustDelta}`
                          : msg.trustDelta}
                      </span>
                    )}
                    <span>{msg.cityTime}</span>
                    {!isPlayer && (
                      <button
                        type="button"
                        onClick={() =>
                          isSpeaking
                            ? onStopSpeaking()
                            : onSpeakMessage(msg.id, msg.text, msg.lang)
                        }
                        title={isSpeaking ? 'Stop speech' : 'Play NPC voice'}
                        aria-label={
                          isSpeaking ? 'Stop speech' : 'Play NPC voice'
                        }
                        className={`p-0.5 rounded transition-colors ${
                          isSpeaking
                            ? 'text-cyan-300 bg-cyan-400/15'
                            : 'text-slate-400 hover:text-cyan-300'
                        }`}
                      >
                        {isSpeaking ? (
                          <VolumeX className="w-3 h-3" />
                        ) : (
                          <Volume2 className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-[13px] leading-relaxed text-slate-100 whitespace-pre-wrap">
                  {msg.text}
                </p>

                {(msg.memoryAdded ||
                  msg.clueUnlocked ||
                  msg.contradictionCaught ||
                  msg.questOffered) && (
                  <div className="mt-2 pt-1.5 border-t border-slate-400/10 flex flex-col gap-1 text-[11px]">
                    {msg.contradictionCaught && (
                      <div className="text-rose-300 font-medium">
                        <span className="text-rose-400/80 mr-1">
                          Contradiction Caught:
                        </span>
                        {msg.contradictionCaught}
                      </div>
                    )}
                    {msg.questOffered && (
                      <div className="text-cyan-200 font-medium">
                        <span className="text-cyan-400/80 mr-1">
                          Quest Offered:
                        </span>
                        {msg.questOffered}
                      </div>
                    )}
                    {msg.memoryAdded && (
                      <div className="text-cyan-300/90">
                        <span className="text-slate-400 mr-1">Memory:</span>
                        {msg.memoryAdded}
                      </div>
                    )}
                    {msg.clueUnlocked && (
                      <div className="text-amber-300 font-medium">
                        <span className="text-amber-400/80 mr-1">Clue:</span>
                        {msg.clueUnlocked}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          );
        })}

        {isSending && (
          <div className="flex justify-start">
            <div className="bg-[#17132B] border border-slate-400/15 rounded-xl rounded-bl-xs px-3 py-2 flex items-center gap-2 text-xs text-slate-300">
              <Loader2 className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
              <span>{profile.shortName} is replying…</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Inline Error Banner */}
      {(apiError || speechError) && (
        <div className="mx-3 mb-2 px-3 py-2 rounded-lg bg-rose-950/60 border border-rose-500/40 flex items-center justify-between gap-2 text-[11px] text-rose-200">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="truncate">{apiError || speechError}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {apiError && (
              <button
                type="button"
                onClick={onRetryLast}
                className="px-2 py-0.5 rounded bg-rose-500/25 hover:bg-rose-500/40 text-rose-100 font-medium"
              >
                Retry
              </button>
            )}
            <button
              type="button"
              onClick={onDismissError}
              className="text-rose-300 hover:text-white"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Compact Quick Prompts & Composer */}
      <div className="shrink-0 border-t border-slate-400/15 bg-[#100D20] p-3 space-y-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <Sparkles className="w-3 h-3 text-amber-400 shrink-0" />
          {quickPrompts.map((promptText, idx) => (
            <button
              key={`${profile.id}-${idx}`}
              type="button"
              disabled={isSending}
              onClick={() => onSendMessage(promptText)}
              className="text-left text-[11px] text-slate-200 bg-[#17132B] hover:bg-[#1F1A3A] border border-slate-400/15 hover:border-cyan-400/45 rounded-md px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 max-w-[215px] truncate disabled:opacity-50"
              title={promptText}
            >
              {promptText}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleListening}
            disabled={isSending}
            title={isListening ? 'Stop voice capture' : 'Speak using microphone'}
            aria-label={isListening ? 'Stop voice capture' : 'Speak using microphone'}
            className={`h-9 w-9 rounded-lg flex items-center justify-center border transition-colors shrink-0 ${
              isListening
                ? 'bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-200'
                : 'bg-[#17132B] border-slate-400/20 text-slate-300 hover:text-cyan-300 hover:border-cyan-400/40'
            }`}
          >
            {isListening ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>

          <input
            type="text"
            value={isListening && interimTranscript ? interimTranscript : input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isSending}
            placeholder={
              isListening
                ? speechLang === 'auto'
                  ? 'Listening (Auto EN / हिंदी)…'
                  : 'Listening…'
                : `Message ${profile.shortName} in English or हिंदी…`
            }
            aria-label={`Message ${profile.name}`}
            className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#17132B] border border-slate-400/20 focus:border-cyan-400/60 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
          />

          <button
            type="submit"
            disabled={isSending || (!input.trim() && !interimTranscript.trim())}
            aria-label="Send message"
            className="h-9 px-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <button
            type="button"
            onClick={onToggleAutoSpeak}
            aria-pressed={autoSpeak}
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border transition-colors whitespace-nowrap ${
              autoSpeak
                ? 'bg-cyan-400/10 border-cyan-400/40 text-cyan-200'
                : 'bg-transparent border-slate-400/15 text-slate-400 hover:text-slate-200'
            }`}
          >
            {autoSpeak ? (
              <Volume2 className="w-3 h-3 text-cyan-400" />
            ) : (
              <VolumeX className="w-3 h-3" />
            )}
            <span>Auto-Speak: {autoSpeak ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSpeechLang}
            title="Switch microphone language mode (Auto EN/Hindi, Hindi only, or English only)"
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border transition-colors whitespace-nowrap font-medium ${
              speechLang === 'auto'
                ? 'bg-cyan-400/10 border-cyan-400/40 text-cyan-200'
                : speechLang === 'hi-IN'
                  ? 'bg-amber-400/15 border-amber-400/45 text-amber-200'
                  : 'bg-transparent border-slate-400/15 text-slate-300 hover:text-white'
            }`}
          >
            <span>
              Mic:{' '}
              {speechLang === 'auto'
                ? 'Auto EN/हिंदी'
                : speechLang === 'hi-IN'
                  ? 'हिंदी'
                  : 'EN'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

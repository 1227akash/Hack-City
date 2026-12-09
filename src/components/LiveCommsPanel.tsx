import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioWaveform,
  Check,
  Copy,
  FileAudio,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Send,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { formatCityTime } from '../data/npcs';
import type {
  NpcId,
  NpcProfile,
  NpcRuntimeState,
  WorldState,
} from '../types/simulation';
import {
  MicPcmStreamer,
  Pcm24kPlayer,
  buildWebSocketUrl,
  fileToBase64,
} from '../utils/pcmAudio';

export type LiveCommsMode = 'voice' | 'transcribe' | 'translate';

interface LiveCommsPanelProps {
  profile: NpcProfile;
  runtime: NpcRuntimeState;
  world: WorldState;
  initialMode?: LiveCommsMode;
  onSendTranscriptToNpc: (text: string) => void;
  onLogLiveExchange: (
    npcId: NpcId,
    playerText: string | null,
    npcText: string | null
  ) => void;
}

interface LiveCaptionItem {
  id: string;
  role: 'user' | 'npc' | 'original' | 'translated';
  text: string;
}

const DEFAULT_VOICE_BY_NPC: Record<NpcId, string> = {
  marco: 'Fenrir',
  elena: 'Kore',
  marcus: 'Charon',
};

const PRESET_VOICES = [
  { id: 'Fenrir', label: 'Fenrir (Deep / Gruff)' },
  { id: 'Kore', label: 'Kore (Warm / Clear)' },
  { id: 'Charon', label: 'Charon (Steady / Noir)' },
  { id: 'Puck', label: 'Puck (Energetic)' },
  { id: 'Zephyr', label: 'Zephyr (Smooth)' },
];

const TARGET_LANGUAGES = [
  { code: 'hi', label: 'Hindi (हिंदी)' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Spanish (Español)' },
  { code: 'fr', label: 'French (Français)' },
  { code: 'ja', label: 'Japanese (日本語)' },
  { code: 'de', label: 'German (Deutsch)' },
  { code: 'ar', label: 'Arabic (العربية)' },
  { code: 'pt', label: 'Portuguese (Português)' },
];

export function LiveCommsPanel({
  profile,
  runtime,
  world,
  initialMode = 'voice',
  onSendTranscriptToNpc,
  onLogLiveExchange,
}: LiveCommsPanelProps) {
  const [mode, setMode] = useState<LiveCommsMode>(initialMode);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [muted, setMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [modelSpeaking, setModelSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Voice conversation state
  const [voiceChoice, setVoiceChoice] = useState<string>(
    DEFAULT_VOICE_BY_NPC[profile.id]
  );
  const [voiceCaptions, setVoiceCaptions] = useState<LiveCaptionItem[]>([]);
  const [liveUserDraft, setLiveUserDraft] = useState('');
  const [liveNpcDraft, setLiveNpcDraft] = useState('');

  // Transcription state
  const [transcribeSegments, setTranscribeSegments] = useState<string[]>([]);
  const [interimText, setInterimText] = useState('');
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [copiedTranscript, setCopiedTranscript] = useState(false);

  // Translation state
  const [targetLang, setTargetLang] = useState('hi');
  const [translateVoice, setTranslateVoice] = useState('mirror');
  const [translateItems, setTranslateItems] = useState<LiveCaptionItem[]>([]);
  const [translateInputDraft, setTranslateInputDraft] = useState('');
  const [translateOutputDraft, setTranslateOutputDraft] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const micRef = useRef<MicPcmStreamer | null>(null);
  const playerRef = useRef<Pcm24kPlayer | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  // Refs for fresh state inside WS/audio callbacks
  const activeNpcIdRef = useRef<NpcId>(profile.id);
  activeNpcIdRef.current = profile.id;
  const userDraftRef = useRef('');
  const npcDraftRef = useRef('');
  const trInDraftRef = useRef('');
  const trOutDraftRef = useRef('');
  const onLogLiveExchangeRef = useRef(onLogLiveExchange);
  onLogLiveExchangeRef.current = onLogLiveExchange;

  useEffect(() => {
    setVoiceChoice(DEFAULT_VOICE_BY_NPC[profile.id]);
  }, [profile.id]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [
    voiceCaptions.length,
    liveUserDraft,
    liveNpcDraft,
    transcribeSegments.length,
    interimText,
    translateItems.length,
    translateInputDraft,
    translateOutputDraft,
  ]);

  const stopSession = useCallback(() => {
    if (micRef.current) {
      micRef.current.stop();
      micRef.current = null;
    }
    if (playerRef.current) {
      playerRef.current.close();
      playerRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    setStatus('idle');
    setMuted(false);
    setMicLevel(0);
    setModelSpeaking(false);
  }, []);

  const stopClipRecorder = useCallback(() => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingClip(false);
  }, []);

  // Clean up everything on unmount
  useEffect(() => {
    return () => {
      stopSession();
      stopClipRecorder();
    };
  }, [stopSession, stopClipRecorder]);

  // Mid-session context update when active NPC or world context changes during a Live Voice call
  useEffect(() => {
    const ws = wsRef.current;
    if (mode === 'voice' && status === 'live' && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'contextUpdate',
          npcId: profile.id,
          world: {
            formattedTime: formatCityTime(world.clockMinutes),
            weather: world.weather,
            cityEvent: world.cityEvent,
          },
          currentTrust: runtime.trust,
          currentEmotion: runtime.emotion,
          secretUnlocked: runtime.secretUnlocked,
          memories: runtime.memories.map((m) => m.fact),
        })
      );
    }
  }, [
    mode,
    status,
    profile.id,
    world.weather,
    world.cityEvent,
    world.clockMinutes,
    runtime.trust,
    runtime.emotion,
    runtime.secretUnlocked,
    runtime.memories,
  ]);

  const handleSwitchMode = (nextMode: LiveCommsMode) => {
    if (nextMode === mode) return;
    stopSession();
    stopClipRecorder();
    setError(null);
    setMode(nextMode);
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      micRef.current?.setMuted(next);
      return next;
    });
  };

  const startLiveSession = async (sessionMode: LiveCommsMode) => {
    stopSession();
    setError(null);
    setStatus('connecting');

    if (sessionMode === 'voice') {
      userDraftRef.current = '';
      npcDraftRef.current = '';
      setLiveUserDraft('');
      setLiveNpcDraft('');
    } else if (sessionMode === 'translate') {
      trInDraftRef.current = '';
      trOutDraftRef.current = '';
      setTranslateInputDraft('');
      setTranslateOutputDraft('');
    } else {
      setInterimText('');
    }

    const endpoint =
      sessionMode === 'voice'
        ? '/ws/live-voice'
        : sessionMode === 'transcribe'
          ? '/ws/live-transcribe'
          : '/ws/live-translate';

    try {
      const mic = new MicPcmStreamer();
      micRef.current = mic;

      if (sessionMode === 'voice' || sessionMode === 'translate') {
        playerRef.current = new Pcm24kPlayer((speaking) =>
          setModelSpeaking(speaking)
        );
      }

      const ws = new WebSocket(buildWebSocketUrl(endpoint));
      wsRef.current = ws;

      ws.onopen = async () => {
        try {
          if (sessionMode === 'voice') {
            ws.send(
              JSON.stringify({
                type: 'start',
                npcId: profile.id,
                voiceName: voiceChoice,
                world: {
                  formattedTime: formatCityTime(world.clockMinutes),
                  weather: world.weather,
                  cityEvent: world.cityEvent,
                },
                currentTrust: runtime.trust,
                currentEmotion: runtime.emotion,
                secretUnlocked: runtime.secretUnlocked,
                memories: runtime.memories.map((m) => m.fact),
              })
            );
          } else if (sessionMode === 'transcribe') {
            ws.send(
              JSON.stringify({
                type: 'start',
                languageCodes: [],
              })
            );
          } else {
            ws.send(
              JSON.stringify({
                type: 'start',
                targetLanguageCode: targetLang,
                voiceName: translateVoice === 'mirror' ? undefined : translateVoice,
              })
            );
          }

          await mic.start(
            (pcmBase64) => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'audio', data: pcmBase64 }));
              }
            },
            (level) => setMicLevel(level)
          );
        } catch (micErr) {
          const msg =
            micErr instanceof Error
              ? micErr.message
              : 'Microphone access was denied. Allow mic permission and try again.';
          setError(msg);
          stopSession();
        }
      };

      ws.onmessage = (event) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        if (data.type === 'ready') {
          setStatus('live');
          return;
        }

        if (data.type === 'error') {
          setError(
            typeof data.message === 'string'
              ? data.message
              : 'Live connection failed.'
          );
          stopSession();
          return;
        }

        if (data.type === 'closed') {
          stopSession();
          return;
        }

        if (data.type === 'audio' && typeof data.data === 'string') {
          playerRef.current?.enqueueBase64Pcm(data.data);
          return;
        }

        if (data.type === 'interrupted') {
          playerRef.current?.interrupt();
          return;
        }

        if (sessionMode === 'voice') {
          if (data.type === 'inputTranscript' && typeof data.text === 'string') {
            userDraftRef.current = `${userDraftRef.current}${data.text}`;
            setLiveUserDraft(userDraftRef.current);
          } else if (
            data.type === 'outputTranscript' &&
            typeof data.text === 'string'
          ) {
            npcDraftRef.current = `${npcDraftRef.current}${data.text}`;
            setLiveNpcDraft(npcDraftRef.current);
          } else if (data.type === 'turnComplete') {
            const finalUser = userDraftRef.current.trim();
            const finalNpc = npcDraftRef.current.trim();
            if (finalUser || finalNpc) {
              const items: LiveCaptionItem[] = [];
              if (finalUser) {
                items.push({
                  id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  role: 'user',
                  text: finalUser,
                });
              }
              if (finalNpc) {
                items.push({
                  id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  role: 'npc',
                  text: finalNpc,
                });
              }
              setVoiceCaptions((prev) => [...prev.slice(-24), ...items]);
              onLogLiveExchangeRef.current(
                activeNpcIdRef.current,
                finalUser || null,
                finalNpc || null
              );
            }
            userDraftRef.current = '';
            npcDraftRef.current = '';
            setLiveUserDraft('');
            setLiveNpcDraft('');
          }
        } else if (sessionMode === 'transcribe') {
          if (
            data.type === 'interimTranscript' &&
            typeof data.text === 'string'
          ) {
            setInterimText(data.text);
          } else if (
            data.type === 'transcript' &&
            typeof data.text === 'string'
          ) {
            const clean = data.text.trim();
            setInterimText('');
            if (clean) {
              setTranscribeSegments((prev) => [...prev, clean]);
            }
          }
        } else if (sessionMode === 'translate') {
          if (data.type === 'inputTranscript' && typeof data.text === 'string') {
            trInDraftRef.current = `${trInDraftRef.current}${data.text}`;
            setTranslateInputDraft(trInDraftRef.current);
          } else if (
            data.type === 'outputTranscript' &&
            typeof data.text === 'string'
          ) {
            trOutDraftRef.current = `${trOutDraftRef.current}${data.text}`;
            setTranslateOutputDraft(trOutDraftRef.current);
          } else if (data.type === 'turnComplete') {
            const orig = trInDraftRef.current.trim();
            const trans = trOutDraftRef.current.trim();
            if (orig || trans) {
              const items: LiveCaptionItem[] = [];
              if (orig) {
                items.push({
                  id: `o-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  role: 'original',
                  text: orig,
                });
              }
              if (trans) {
                items.push({
                  id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  role: 'translated',
                  text: trans,
                });
              }
              setTranslateItems((prev) => [...prev.slice(-24), ...items]);
            }
            trInDraftRef.current = '';
            trOutDraftRef.current = '';
            setTranslateInputDraft('');
            setTranslateOutputDraft('');
          }
        }
      };

      ws.onerror = () => {
        setError('WebSocket connection error. Please try reconnecting.');
        stopSession();
      };

      ws.onclose = () => {
        setStatus((prev) => (prev === 'idle' ? 'idle' : 'idle'));
      };
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to start live session.'
      );
      stopSession();
    }
  };

  const transcribeBlob = async (blob: Blob, fallbackMime = 'audio/webm') => {
    setError(null);
    setIsUploadingAudio(true);
    try {
      const base64 = await fileToBase64(blob);
      const mimeType =
        blob.type && (blob.type.startsWith('audio/') || blob.type === 'video/webm')
          ? blob.type.split(';')[0]
          : fallbackMime;

      const res = await fetch('/api/audio/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: base64, mimeType }),
      });
      const json = (await res.json()) as { transcript?: string; error?: string };
      if (!res.ok) {
        throw new Error(json?.error || `Transcription failed (${res.status})`);
      }
      if (json.transcript) {
        setTranscribeSegments((prev) => [...prev, json.transcript!]);
      } else {
        setError('No speech detected in that audio clip.');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to transcribe audio file.'
      );
    } finally {
      setIsUploadingAudio(false);
    }
  };

  const handleAudioFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 16 * 1024 * 1024) {
      setError('Audio file is too large (max 16 MB).');
      return;
    }
    await transcribeBlob(file, file.type || 'audio/mp3');
  };

  const handleToggleClipRecord = async () => {
    if (isRecordingClip) {
      stopClipRecorder();
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recordedChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        for (const track of stream.getTracks()) track.stop();
        const blob = new Blob(recordedChunksRef.current, {
          type: mimeType || 'audio/webm',
        });
        recordedChunksRef.current = [];
        if (blob.size > 0) {
          void transcribeBlob(blob, mimeType || 'audio/webm');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingClip(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not access microphone for clip recording.'
      );
    }
  };

  const combinedTranscript = transcribeSegments.join(' ').trim();

  const handleCopyTranscript = async () => {
    if (!combinedTranscript) return;
    try {
      await navigator.clipboard.writeText(combinedTranscript);
      setCopiedTranscript(true);
      window.setTimeout(() => setCopiedTranscript(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const waveformBars = [0.45, 0.85, 1, 0.72, 0.92, 0.55, 0.8, 0.6];

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0B0917]">
      {/* Mode Switcher Bar */}
      <div className="px-3.5 pt-3 pb-2.5 border-b border-slate-400/15 bg-[#100D20] shrink-0 space-y-2.5">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0917] border border-slate-400/15">
          <button
            type="button"
            onClick={() => handleSwitchMode('voice')}
            className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              mode === 'voice'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <AudioWaveform className="w-3.5 h-3.5 shrink-0" />
            <span>Voice Call</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMode('transcribe')}
            className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              mode === 'transcribe'
                ? 'bg-fuchsia-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <FileAudio className="w-3.5 h-3.5 shrink-0" />
            <span>Transcribe</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMode('translate')}
            className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              mode === 'translate'
                ? 'bg-amber-400 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Languages className="w-3.5 h-3.5 shrink-0" />
            <span>Translate</span>
          </button>
        </div>

        {/* Mode-specific Controls */}
        {mode === 'voice' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={profile.portraitUrl}
                  alt={profile.name}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-md object-cover border border-cyan-400/40 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {profile.name}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {status === 'live'
                      ? modelSpeaking
                        ? 'Speaking live…'
                        : muted
                          ? 'Mic muted'
                          : 'Listening — speak in EN or हिंदी'
                      : 'Real-time voice channel'}
                  </div>
                </div>
              </div>

              <select
                value={voiceChoice}
                disabled={status !== 'idle'}
                onChange={(e) => setVoiceChoice(e.target.value)}
                aria-label="NPC Live Voice"
                className="bg-[#17132B] border border-slate-400/20 rounded-md px-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-cyan-400 disabled:opacity-60 max-w-[130px]"
              >
                {PRESET_VOICES.map((v) => (
                  <option key={v.id} value={v.id} className="bg-[#17132B]">
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              {status === 'idle' ? (
                <button
                  type="button"
                  onClick={() => void startLiveSession('voice')}
                  className="flex-1 h-9 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call {profile.shortName} Live</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={stopSession}
                    className="flex-1 h-9 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                  >
                    {status === 'connecting' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <PhoneOff className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {status === 'connecting' ? 'Connecting…' : 'End Call'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    title={muted ? 'Unmute microphone' : 'Mute microphone'}
                    className={`h-9 w-10 rounded-lg border flex items-center justify-center transition-colors ${
                      muted
                        ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                        : 'bg-[#17132B] border-slate-400/20 text-slate-200 hover:border-cyan-400/40'
                    }`}
                  >
                    {muted ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {mode === 'transcribe' && (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Stream live speech-to-text or upload/record an audio clip in any
              language, then send directly to {profile.shortName}.
            </p>
            <div className="flex items-center gap-1.5">
              {status === 'idle' ? (
                <button
                  type="button"
                  disabled={isUploadingAudio || isRecordingClip}
                  onClick={() => void startLiveSession('transcribe')}
                  className="flex-1 h-9 rounded-lg bg-fuchsia-500 hover:bg-fuchsia-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Live Stream</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopSession}
                  className="flex-1 h-9 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  {status === 'connecting' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Square className="w-3 h-3 fill-current" />
                  )}
                  <span>
                    {status === 'connecting' ? 'Connecting…' : 'Stop Stream'}
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={status !== 'idle' || isUploadingAudio}
                onClick={() => void handleToggleClipRecord()}
                title="Record a voice clip and transcribe"
                className={`h-9 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0 disabled:opacity-50 ${
                  isRecordingClip
                    ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                    : 'bg-[#17132B] border-slate-400/20 text-slate-200 hover:border-fuchsia-400/50'
                }`}
              >
                {isRecordingClip ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <AudioWaveform className="w-3.5 h-3.5 text-fuchsia-300" />
                    <span>Clip</span>
                  </>
                )}
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                onChange={handleAudioFileSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={status !== 'idle' || isUploadingAudio || isRecordingClip}
                onClick={() => fileInputRef.current?.click()}
                title="Upload audio file to transcribe"
                className="h-9 px-2.5 rounded-lg bg-[#17132B] border border-slate-400/20 hover:border-fuchsia-400/50 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0 disabled:opacity-50"
              >
                {isUploadingAudio ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-fuchsia-300" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-fuchsia-300" />
                )}
                <span>Upload</span>
              </button>
            </div>
          </div>
        )}

        {mode === 'translate' && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                  Translate Into
                </span>
                <select
                  value={targetLang}
                  disabled={status !== 'idle'}
                  onChange={(e) => setTargetLang(e.target.value)}
                  className="w-full bg-[#17132B] border border-slate-400/20 rounded-md px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400 disabled:opacity-60"
                >
                  {TARGET_LANGUAGES.map((lang) => (
                    <option
                      key={lang.code}
                      value={lang.code}
                      className="bg-[#17132B]"
                    >
                      {lang.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                  Voice Output
                </span>
                <select
                  value={translateVoice}
                  disabled={status !== 'idle'}
                  onChange={(e) => setTranslateVoice(e.target.value)}
                  className="w-full bg-[#17132B] border border-slate-400/20 rounded-md px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400 disabled:opacity-60"
                >
                  <option value="mirror" className="bg-[#17132B]">
                    Mirror Speaker
                  </option>
                  {PRESET_VOICES.map((v) => (
                    <option key={v.id} value={v.id} className="bg-[#17132B]">
                      {v.id}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex items-center gap-2">
              {status === 'idle' ? (
                <button
                  type="button"
                  onClick={() => void startLiveSession('translate')}
                  className="flex-1 h-9 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                >
                  <Languages className="w-3.5 h-3.5" />
                  <span>Start Live Interpreter</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={stopSession}
                    className="flex-1 h-9 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                  >
                    {status === 'connecting' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Square className="w-3 h-3 fill-current" />
                    )}
                    <span>
                      {status === 'connecting'
                        ? 'Connecting…'
                        : 'Stop Interpreter'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    title={muted ? 'Unmute microphone' : 'Mute microphone'}
                    className={`h-9 w-10 rounded-lg border flex items-center justify-center transition-colors ${
                      muted
                        ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                        : 'bg-[#17132B] border-slate-400/20 text-slate-200 hover:border-amber-400/40'
                    }`}
                  >
                    {muted ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Compact Live Audio Visualizer Bar */}
        {status === 'live' && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B0917] border border-slate-400/15">
            <div className="flex items-center gap-2 text-[11px]">
              <Volume2
                className={`w-3.5 h-3.5 ${
                  modelSpeaking
                    ? 'text-cyan-400'
                    : mode === 'translate'
                      ? 'text-amber-400'
                      : 'text-fuchsia-400'
                }`}
              />
              <span className="text-slate-300 font-medium">
                {modelSpeaking
                  ? mode === 'translate'
                    ? 'Translating audio…'
                    : `${profile.shortName} speaking…`
                  : muted
                    ? 'Microphone muted'
                    : 'Mic live — speak naturally'}
              </span>
            </div>
            <div className="flex items-center gap-0.5 h-4">
              {waveformBars.map((scale, i) => {
                const activity = modelSpeaking ? 0.85 : micLevel;
                const heightPct = Math.max(
                  18,
                  Math.min(100, Math.round(activity * scale * 100))
                );
                return (
                  <span
                    key={i}
                    className={`w-1 rounded-full transition-all duration-75 ${
                      modelSpeaking
                        ? 'bg-cyan-400'
                        : mode === 'translate'
                          ? 'bg-amber-400'
                          : 'bg-fuchsia-400'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Inline Error Banner */}
      {error && (
        <div className="mx-3 mt-2.5 px-3 py-2 rounded-lg bg-rose-950/60 border border-rose-500/40 flex items-center justify-between gap-2 text-[11px] text-rose-200 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="break-words">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-300 hover:text-white shrink-0"
          >
            ×
          </button>
        </div>
      )}

      {/* Mode Feed Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5">
        {mode === 'voice' && (
          <>
            {voiceCaptions.length === 0 && !liveUserDraft && !liveNpcDraft ? (
              <div className="rounded-xl border border-dashed border-slate-400/20 bg-[#17132B]/40 p-4 text-xs text-slate-400 leading-relaxed space-y-2">
                <p className="text-slate-200 font-medium">
                  Hands-Free Voice Channel — {profile.shortName}
                </p>
                <p>
                  Press <strong className="text-cyan-300">Call {profile.shortName} Live</strong>{' '}
                  and speak naturally in English or Hindi. You can interrupt
                  mid-sentence, and {profile.shortName} reacts to Hack City&apos;s
                  live time, weather, heist status, and memories.
                </p>
              </div>
            ) : (
              <>
                {voiceCaptions.map((item) => (
                  <div
                    key={item.id}
                    className={`flex ${
                      item.role === 'user' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <div
                      className={`max-w-[90%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                        item.role === 'user'
                          ? 'bg-cyan-500/15 border border-cyan-400/35 text-slate-100'
                          : 'bg-[#17132B] border border-slate-400/15 text-slate-100'
                      }`}
                    >
                      <div className="text-[10px] font-medium text-slate-400 mb-0.5">
                        {item.role === 'user' ? 'You' : profile.shortName}
                      </div>
                      <p className="whitespace-pre-wrap">{item.text}</p>
                    </div>
                  </div>
                ))}

                {liveUserDraft && (
                  <div className="flex justify-end">
                    <div className="max-w-[90%] rounded-xl px-3 py-2 text-xs bg-cyan-500/10 border border-cyan-400/30 text-cyan-100 italic">
                      {liveUserDraft}
                    </div>
                  </div>
                )}

                {liveNpcDraft && (
                  <div className="flex justify-start">
                    <div className="max-w-[90%] rounded-xl px-3 py-2 text-xs bg-[#17132B] border border-cyan-400/30 text-slate-100">
                      <div className="text-[10px] font-medium text-cyan-300 mb-0.5">
                        {profile.shortName} · live
                      </div>
                      <p className="whitespace-pre-wrap">{liveNpcDraft}</p>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {mode === 'transcribe' && (
          <div className="space-y-3">
            <div className="rounded-xl bg-[#17132B] border border-slate-400/20 p-3.5 min-h-[160px] space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="font-medium text-slate-200">
                  Live &amp; Audio Transcript
                </span>
                {transcribeSegments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTranscribeSegments([]);
                      setInterimText('');
                    }}
                    className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-300"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              {isUploadingAudio ? (
                <div className="flex items-center gap-2 text-xs text-fuchsia-300 py-6 justify-center">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Transcribing audio clip…</span>
                </div>
              ) : !combinedTranscript && !interimText ? (
                <p className="text-xs text-slate-400 leading-relaxed pt-2">
                  Tap <strong className="text-fuchsia-300">Live Stream</strong>{' '}
                  for real-time streaming speech-to-text, record a quick{' '}
                  <strong className="text-slate-200">Clip</strong>, or{' '}
                  <strong className="text-slate-200">Upload</strong> any audio
                  file (English, Hindi, or multilingual).
                </p>
              ) : (
                <div className="text-[13px] leading-relaxed text-slate-100 whitespace-pre-wrap">
                  {combinedTranscript}
                  {interimText && (
                    <span className="text-fuchsia-300/85 italic">
                      {combinedTranscript ? ' ' : ''}
                      {interimText}
                    </span>
                  )}
                </div>
              )}
            </div>

            {combinedTranscript && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const text = combinedTranscript;
                    setTranscribeSegments([]);
                    setInterimText('');
                    stopSession();
                    onSendTranscriptToNpc(text);
                  }}
                  className="flex-1 h-9 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send to {profile.shortName}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyTranscript()}
                  className="h-9 px-3 rounded-lg bg-[#17132B] border border-slate-400/20 hover:border-cyan-400/40 text-slate-200 text-xs flex items-center gap-1.5 transition-colors"
                >
                  {copiedTranscript ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedTranscript ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {mode === 'translate' && (
          <>
            {translateItems.length === 0 &&
            !translateInputDraft &&
            !translateOutputDraft ? (
              <div className="rounded-xl border border-dashed border-slate-400/20 bg-[#17132B]/40 p-4 text-xs text-slate-400 leading-relaxed space-y-2">
                <p className="text-slate-200 font-medium">
                  Real-Time Speech-to-Speech Interpreter
                </p>
                <p>
                  Pick a target language above, tap{' '}
                  <strong className="text-amber-300">Start Live Interpreter</strong>,
                  and speak naturally. You&apos;ll hear live translated voice
                  audio and see side-by-side original and translated captions.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {translateItems.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl px-3 py-2 text-xs leading-relaxed border ${
                      item.role === 'original'
                        ? 'bg-[#17132B] border-slate-400/15 text-slate-300'
                        : 'bg-amber-500/10 border-amber-400/35 text-amber-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span
                        className={`text-[10px] font-medium uppercase tracking-wider ${
                          item.role === 'original'
                            ? 'text-slate-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {item.role === 'original'
                          ? 'Original Speech'
                          : `Translated (${targetLang.toUpperCase()})`}
                      </span>
                      {item.role === 'translated' && (
                        <button
                          type="button"
                          onClick={() => {
                            stopSession();
                            onSendTranscriptToNpc(item.text);
                          }}
                          className="text-[10px] text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1"
                        >
                          <Send className="w-2.5 h-2.5" />
                          <span>Send to {profile.shortName}</span>
                        </button>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap">{item.text}</p>
                  </div>
                ))}

                {translateInputDraft && (
                  <div className="rounded-xl px-3 py-2 text-xs bg-[#17132B] border border-slate-400/20 text-slate-300 italic">
                    {translateInputDraft}
                  </div>
                )}

                {translateOutputDraft && (
                  <div className="rounded-xl px-3 py-2 text-xs bg-amber-500/10 border border-amber-400/35 text-amber-100">
                    <div className="text-[10px] font-medium text-amber-300 mb-0.5">
                      Translating…
                    </div>
                    <p className="whitespace-pre-wrap">{translateOutputDraft}</p>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        <div ref={scrollEndRef} />
      </div>
    </div>
  );
}

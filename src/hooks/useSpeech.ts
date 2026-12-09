import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  NpcVoiceProfile,
  SpeechInputLang,
  SpeechLang,
} from '../types/simulation';
import { MicPcmStreamer, buildWebSocketUrl } from '../utils/pcmAudio';

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function detectSpokenLang(text: string, langHint?: SpeechLang): SpeechLang {
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  if (langHint === 'hi-IN') return 'hi-IN';
  return 'en-US';
}

export function useSpeech(
  onFinalTranscript: (transcript: string) => void,
  recognitionLang: SpeechInputLang = 'auto'
) {
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(
    null
  );

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const liveWsRef = useRef<WebSocket | null>(null);
  const liveMicRef = useRef<MicPcmStreamer | null>(null);
  const liveTranscriptRef = useRef<string>('');
  const liveInterimRef = useRef<string>('');
  const silenceTimerRef = useRef<number | null>(null);
  const callbackRef = useRef(onFinalTranscript);
  callbackRef.current = onFinalTranscript;

  const isSttSupported =
    Boolean(getSpeechRecognitionConstructor()) ||
    (typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia));
  const isTtsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  // Prime browser TTS voice list early (Chrome populates voices asynchronously)
  useEffect(() => {
    if (!isTtsSupported) return;
    const warmVoices = () => {
      window.speechSynthesis.getVoices();
    };
    warmVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', warmVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', warmVoices);
    };
  }, [isTtsSupported]);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
  }, []);

  const speak = useCallback(
    (
      text: string,
      voiceProfile: NpcVoiceProfile,
      messageId?: string,
      langHint?: SpeechLang
    ) => {
      if (!isTtsSupported || !text.trim()) return;
      window.speechSynthesis.cancel();

      const targetLang = detectSpokenLang(text, langHint);
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = targetLang;
      utterance.pitch = voiceProfile.pitch;
      utterance.rate = voiceProfile.rate;
      utterance.volume = 1;

      const voices = window.speechSynthesis.getVoices();
      const langPrefix = targetLang === 'hi-IN' ? 'hi' : 'en';
      const matchingVoices = voices.filter((v) =>
        v.lang.toLowerCase().startsWith(langPrefix)
      );
      if (matchingVoices.length > 0) {
        // Prefer Indian English / Hindi voices when available for authentic Hack City cast
        const indianFirst =
          targetLang === 'en-US'
            ? [
                ...matchingVoices.filter((v) =>
                  v.lang.toLowerCase().includes('en-in')
                ),
                ...matchingVoices.filter(
                  (v) => !v.lang.toLowerCase().includes('en-in')
                ),
              ]
            : matchingVoices;

        const preferred = indianFirst.find((v) => {
          const name = v.name.toLowerCase();
          if (voiceProfile.preferredGender === 'female') {
            return (
              name.includes('female') ||
              name.includes('lekha') ||
              name.includes('swara') ||
              name.includes('neerja') ||
              name.includes('veena') ||
              name.includes('samantha') ||
              name.includes('victoria') ||
              name.includes('zira') ||
              name.includes('google हिन्दी') ||
              name.includes('google us english')
            );
          }
          return (
            name.includes('male') ||
            name.includes('madhur') ||
            name.includes('prabhat') ||
            name.includes('rishi') ||
            name.includes('daniel') ||
            name.includes('david') ||
            name.includes('alex')
          );
        });
        utterance.voice = preferred || indianFirst[0];
      }

      if (messageId) {
        setSpeakingMessageId(messageId);
      }
      utterance.onend = () => setSpeakingMessageId(null);
      utterance.onerror = () => setSpeakingMessageId(null);

      window.speechSynthesis.speak(utterance);
    },
    [isTtsSupported]
  );

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const cleanupLiveAutoCapture = useCallback(
    (emitCaptured: boolean) => {
      clearSilenceTimer();
      if (liveMicRef.current) {
        liveMicRef.current.stop();
        liveMicRef.current = null;
      }
      if (liveWsRef.current) {
        const ws = liveWsRef.current;
        liveWsRef.current = null;
        try {
          ws.onclose = null;
          ws.onerror = null;
          ws.onmessage = null;
          ws.close();
        } catch {
          // Ignore close errors
        }
      }

      const combined = `${liveTranscriptRef.current} ${liveInterimRef.current}`
        .replace(/\s+/g, ' ')
        .trim();
      liveTranscriptRef.current = '';
      liveInterimRef.current = '';
      setIsListening(false);
      setInterimTranscript('');

      if (emitCaptured && combined) {
        callbackRef.current(combined);
      }
    },
    [clearSilenceTimer]
  );

  const stopListening = useCallback(() => {
    if (liveWsRef.current || liveMicRef.current) {
      cleanupLiveAutoCapture(true);
      return;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped recognition
      }
    }
    setIsListening(false);
    setInterimTranscript('');
  }, [cleanupLiveAutoCapture]);

  const startBrowserSpeechRecognition = useCallback(
    (langCode: string) => {
      const Ctor = getSpeechRecognitionConstructor();
      if (!Ctor) {
        setSpeechError(
          'Voice input is not supported in this browser. Try Chrome or Edge.'
        );
        return;
      }

      const recognition = new Ctor();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = langCode;

      let finalText = '';

      recognition.onresult = (event) => {
        let interim = '';
        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          const piece = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalText += piece;
          } else {
            interim += piece;
          }
        }
        setInterimTranscript(interim || finalText);
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed') {
          setSpeechError(
            'Microphone access was blocked. Allow microphone permission to speak.'
          );
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          setSpeechError(`Voice capture error: ${event.error}`);
        }
        setIsListening(false);
        setInterimTranscript('');
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
        const cleaned = finalText.trim();
        if (cleaned) {
          callbackRef.current(cleaned);
        }
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      try {
        recognition.start();
      } catch {
        setIsListening(false);
        setSpeechError('Could not start microphone capture.');
      }
    },
    []
  );

  const startAutoBilingualCapture = useCallback(() => {
    liveTranscriptRef.current = '';
    liveInterimRef.current = '';
    setInterimTranscript('');
    setIsListening(true);

    let fellBack = false;
    const fallbackToBrowser = () => {
      if (fellBack) return;
      fellBack = true;
      cleanupLiveAutoCapture(false);
      // Chrome en-IN handles Indian English & Romanized Hinglish gracefully
      startBrowserSpeechRecognition('en-IN');
    };

    const scheduleAutoSend = () => {
      clearSilenceTimer();
      silenceTimerRef.current = window.setTimeout(() => {
        cleanupLiveAutoCapture(true);
      }, 1700);
    };

    try {
      const mic = new MicPcmStreamer();
      liveMicRef.current = mic;
      const ws = new WebSocket(buildWebSocketUrl('/ws/live-transcribe'));
      liveWsRef.current = ws;

      ws.onopen = async () => {
        try {
          ws.send(JSON.stringify({ type: 'start', languageCodes: [] }));
          await mic.start((pcmBase64) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'audio', data: pcmBase64 }));
            }
          });
        } catch (micErr) {
          cleanupLiveAutoCapture(false);
          setSpeechError(
            micErr instanceof Error
              ? micErr.message
              : 'Microphone access was blocked. Allow microphone permission to speak.'
          );
        }
      };

      ws.onmessage = (event) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        if (data.type === 'error') {
          fallbackToBrowser();
          return;
        }

        if (
          data.type === 'interimTranscript' &&
          typeof data.text === 'string'
        ) {
          liveInterimRef.current = data.text;
          const preview = `${liveTranscriptRef.current} ${data.text}`
            .replace(/\s+/g, ' ')
            .trim();
          setInterimTranscript(preview);
          if (preview) scheduleAutoSend();
        } else if (data.type === 'transcript' && typeof data.text === 'string') {
          const piece = data.text.trim();
          liveInterimRef.current = '';
          if (piece) {
            liveTranscriptRef.current = `${liveTranscriptRef.current} ${piece}`.trim();
            setInterimTranscript(liveTranscriptRef.current);
            scheduleAutoSend();
          }
        }
      };

      ws.onerror = () => {
        fallbackToBrowser();
      };

      ws.onclose = () => {
        if (!fellBack && liveWsRef.current === ws) {
          cleanupLiveAutoCapture(true);
        }
      };
    } catch {
      fallbackToBrowser();
    }
  }, [
    cleanupLiveAutoCapture,
    clearSilenceTimer,
    startBrowserSpeechRecognition,
  ]);

  const toggleListening = useCallback(() => {
    setSpeechError(null);
    if (isListening) {
      stopListening();
      return;
    }

    stopSpeaking();

    if (recognitionLang === 'auto') {
      startAutoBilingualCapture();
    } else {
      startBrowserSpeechRecognition(recognitionLang);
    }
  }, [
    isListening,
    recognitionLang,
    startAutoBilingualCapture,
    startBrowserSpeechRecognition,
    stopListening,
    stopSpeaking,
  ]);

  useEffect(() => {
    return () => {
      cleanupLiveAutoCapture(false);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore cleanup errors
        }
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [cleanupLiveAutoCapture]);

  return {
    isListening,
    interimTranscript,
    speechError,
    clearSpeechError: () => setSpeechError(null),
    isSttSupported,
    isTtsSupported,
    speakingMessageId,
    speak,
    stopSpeaking,
    toggleListening,
  };
}

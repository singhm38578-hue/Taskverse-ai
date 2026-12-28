import { useCallback, useEffect, useRef, useState } from 'react';
import { VoiceLanguageCode } from '../types';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

export type MicPermissionState =
  | 'unknown'
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'blocked'
  | 'unavailable'
  | 'unsupported'
  | 'insecure_context';

export interface UseVoiceSpeechOptions {
  language: VoiceLanguageCode;
  onFinalTranscript?: (text: string) => void;
  muted?: boolean;
  selectedVoiceURI?: string;
}

export const ANDROID_CHROME_MIC_HELP =
  'On Android Chrome: tap the lock/tune icon in the address bar → Permissions → Microphone → Allow, then reload this page.';

export function getVoiceOptionId(voice: Pick<SpeechSynthesisVoice, 'voiceURI' | 'lang' | 'name'>): string {
  return `${voice.voiceURI}::${voice.lang}::${voice.name}`;
}

export function resolveSpeechLocale(code: VoiceLanguageCode): string {
  if (code === 'hinglish') return 'en-IN';
  return code;
}

export function isStopListeningPhrase(text: string): boolean {
  const cleaned = text.toLowerCase().replace(/[.,!?।]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > 48) return false;
  return /^(stop listening|stop mic|turn off mic|mic off|stop recording|sunna band karo|sunna band|mic band karo|awaz band karo|band karo|सुनना बंद करो|माइक बंद करो|बंद करो)$/.test(
    cleaned
  );
}

export function useVoiceSpeech({
  language,
  onFinalTranscript,
  muted = false,
  selectedVoiceURI = '',
}: UseVoiceSpeechOptions) {
  const [recognitionSupported, setRecognitionSupported] = useState(false);
  const [synthesisSupported, setSynthesisSupported] = useState(false);
  const [isSecure, setIsSecure] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<MicPermissionState>('unknown');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [internalVoiceURI, setInternalVoiceURI] = useState(selectedVoiceURI);
  const [isMuted, setIsMuted] = useState(muted);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const pausedBufferRef = useRef('');
  const pausingRef = useRef(false);
  const abortingRef = useRef(false);
  const permissionStateRef = useRef<MicPermissionState>('unknown');
  permissionStateRef.current = permissionState;
  const onFinalRef = useRef(onFinalTranscript);
  onFinalRef.current = onFinalTranscript;
  const mutedRef = useRef(isMuted);
  mutedRef.current = isMuted;
  const voiceURIRef = useRef(internalVoiceURI);
  voiceURIRef.current = internalVoiceURI;

  useEffect(() => {
    setIsMuted(muted);
  }, [muted]);

  useEffect(() => {
    if (selectedVoiceURI) setInternalVoiceURI(selectedVoiceURI);
  }, [selectedVoiceURI]);

  // Detect real browser capabilities, HTTPS context, and existing mic permission
  useEffect(() => {
    const secure =
      typeof window !== 'undefined' &&
      (window.isSecureContext ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1');
    setIsSecure(Boolean(secure));

    const recCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    setRecognitionSupported(Boolean(recCtor));
    setSynthesisSupported(
      typeof window.speechSynthesis !== 'undefined' &&
        typeof SpeechSynthesisUtterance !== 'undefined'
    );

    if (!secure) {
      setPermissionState('insecure_context');
    } else if (!recCtor) {
      setPermissionState('unsupported');
    } else if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          if (status.state === 'granted') setPermissionState('granted');
          else if (status.state === 'denied') setPermissionState('blocked');
          else setPermissionState('prompt');
          status.onchange = () => {
            if (status.state === 'granted') setPermissionState('granted');
            else if (status.state === 'denied') setPermissionState('blocked');
            else setPermissionState('prompt');
          };
        })
        .catch(() => {
          setPermissionState('unknown');
        });
    }

    if (typeof window.speechSynthesis !== 'undefined') {
      const loadVoices = () => {
        try {
          const raw = window.speechSynthesis.getVoices() || [];
          const seen = new Set<string>();
          const unique: SpeechSynthesisVoice[] = [];
          for (const v of raw) {
            const id = getVoiceOptionId(v);
            if (!seen.has(id)) {
              seen.add(id);
              unique.push(v);
            }
          }
          setVoices(unique);
        } catch {
          setVoices([]);
        }
      };
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
      return () => {
        window.speechSynthesis.onvoiceschanged = null;
      };
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window.speechSynthesis === 'undefined') return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore cancel errors
    }
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    (text: string, langOverride?: VoiceLanguageCode, onEnd?: () => void) => {
      if (mutedRef.current) {
        onEnd?.();
        return false;
      }
      if (
        typeof window.speechSynthesis === 'undefined' ||
        typeof SpeechSynthesisUtterance === 'undefined'
      ) {
        setError('Speech playback (SpeechSynthesis) is not supported in this browser.');
        onEnd?.();
        return false;
      }
      const clean = text.trim();
      if (!clean) {
        onEnd?.();
        return false;
      }
      try {
        // Cancel any previous utterance to prevent overlapping speech
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(clean);
        const targetLang = resolveSpeechLocale(langOverride || language);
        utter.lang = targetLang;
        utter.rate = 1.0;
        utter.pitch = 1.0;

        const available = window.speechSynthesis.getVoices() || voices;
        const chosenByUser = voiceURIRef.current
          ? available.find(
              (v) =>
                getVoiceOptionId(v) === voiceURIRef.current ||
                v.voiceURI === voiceURIRef.current
            )
          : undefined;
        if (chosenByUser) {
          utter.voice = chosenByUser;
        } else {
          const langPrefix = targetLang.split('-')[0].toLowerCase();
          const exactMatch = available.find(
            (v) => v.lang.toLowerCase() === targetLang.toLowerCase()
          );
          const prefixMatch = available.find((v) =>
            v.lang.toLowerCase().startsWith(langPrefix)
          );
          if (exactMatch) utter.voice = exactMatch;
          else if (prefixMatch) utter.voice = prefixMatch;
        }

        utter.onstart = () => setIsSpeaking(true);
        utter.onend = () => {
          setIsSpeaking(false);
          onEnd?.();
        };
        utter.onerror = (evt) => {
          setIsSpeaking(false);
          if (evt.error !== 'interrupted' && evt.error !== 'canceled') {
            setError(
              `Speech playback error (${evt.error || 'unknown'}). Text response remains visible.`
            );
          }
          onEnd?.();
        };
        window.speechSynthesis.speak(utter);
        return true;
      } catch (err) {
        setIsSpeaking(false);
        setError(err instanceof Error ? err.message : 'Unable to start speech playback.');
        onEnd?.();
        return false;
      }
    },
    [language, voices]
  );

  /**
   * Explicit pre-flight microphone permission check via getUserMedia so users
   * see a real browser prompt before SpeechRecognition runs (essential on Android Chrome).
   */
  const requestMicPermission = useCallback(async (): Promise<boolean> => {
    setError(null);
    if (!isSecure) {
      setPermissionState('insecure_context');
      setError('Microphone access requires HTTPS (or localhost). Open this app on a secure HTTPS URL.');
      return false;
    }
    if (!recognitionSupported) {
      setPermissionState('unsupported');
      setError('Speech recognition is not supported in this browser. Use Chrome, Edge, or Safari, or type below.');
      return false;
    }
    if (permissionStateRef.current === 'granted') {
      return true;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser does not expose MediaDevices microphone permissions. Try Chrome on Android or desktop, or use the text input below.');
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Release stream immediately — SpeechRecognition will capture audio cleanly
      stream.getTracks().forEach((t) => t.stop());
      setPermissionState('granted');
      return true;
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setPermissionState('blocked');
        setError(`Microphone permission was denied or blocked. ${ANDROID_CHROME_MIC_HELP}`);
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setPermissionState('unavailable');
        setError('No microphone device was found. Connect a microphone or use the text input below.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setPermissionState('unavailable');
        setError('Microphone is currently in use by another app. Close other audio apps and retry.');
      } else {
        setPermissionState('denied');
        setError(`Unable to access microphone (${name || 'error'}). ${ANDROID_CHROME_MIC_HELP}`);
      }
      return false;
    }
  }, [isSecure, recognitionSupported]);

  const abortListening = useCallback(() => {
    abortingRef.current = true;
    pausingRef.current = false;
    pausedBufferRef.current = '';
    setIsPaused(false);
    setInterimTranscript('');
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  const stopListening = useCallback(() => {
    pausingRef.current = false;
    pausedBufferRef.current = '';
    setIsPaused(false);
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        try {
          rec.abort();
        } catch {
          // ignore
        }
      }
    }
    setIsListening(false);
  }, []);

  const pauseListening = useCallback(() => {
    if (!isListening) return;
    pausingRef.current = true;
    setIsPaused(true);
    setIsListening(false);
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // ignore stop errors
      }
    }
  }, [isListening]);

  const startListening = useCallback((seedPrefix = '') => {
    setError(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError('You appear to be offline. Reconnect to the internet for speech recognition, or type your command below.');
      return false;
    }
    if (!isSecure) {
      setPermissionState('insecure_context');
      setError('Microphone requires HTTPS (or localhost). Open this app over HTTPS.');
      return false;
    }
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) {
      setRecognitionSupported(false);
      setPermissionState('unsupported');
      setError('Speech recognition is not supported in this browser. Use Chrome, Edge, or Safari, or type your command below.');
      return false;
    }

    stopSpeaking();
    pausingRef.current = false;
    abortingRef.current = false;
    setIsPaused(false);

    // Abort any stale recognition instance before starting a new one
    if (recognitionRef.current) {
      try {
        abortingRef.current = true;
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      abortingRef.current = false;
    }

    try {
      const rec = new Ctor();
      rec.lang = resolveSpeechLocale(language);
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let finalText = seedPrefix.trim();
      pausedBufferRef.current = finalText;

      // Do NOT set isListening=true until the browser genuinely fires onstart
      rec.onstart = () => {
        setIsListening(true);
        setInterimTranscript('');
        setPermissionState('granted');
      };

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const chunk = result[0]?.transcript || '';
          if (result.isFinal) {
            finalText += (finalText ? ' ' : '') + chunk.trim();
          } else {
            interim += chunk;
          }
        }
        const combined = (finalText + (interim ? ' ' + interim : '')).trim();
        pausedBufferRef.current = finalText.trim();
        setInterimTranscript(combined);
      };

      rec.onerror = (event) => {
        setIsListening(false);
        pausingRef.current = false;
        switch (event.error) {
          case 'not-allowed':
          case 'service-not-allowed':
            setPermissionState('blocked');
            setError(`Microphone permission denied. ${ANDROID_CHROME_MIC_HELP}`);
            break;
          case 'no-speech':
            setError('No speech detected. Tap Start Listening and speak clearly, or type below.');
            break;
          case 'audio-capture':
            setPermissionState('unavailable');
            setError('No microphone detected on this device. Connect a microphone or use the text input below.');
            break;
          case 'network':
            setError('Speech recognition network error. Check internet connectivity or use the text input below.');
            break;
          case 'aborted':
            break;
          default:
            setError(`Speech recognition error: ${event.error}. Use the text input below as a fallback.`);
        }
      };

      rec.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
        if (abortingRef.current) {
          abortingRef.current = false;
          pausingRef.current = false;
          pausedBufferRef.current = '';
          setInterimTranscript('');
          return;
        }
        if (pausingRef.current) {
          // Keep buffered text visible while paused so user can resume or edit
          pausingRef.current = false;
          setInterimTranscript(pausedBufferRef.current);
          return;
        }
        const committed = finalText.trim();
        pausedBufferRef.current = '';
        setInterimTranscript('');
        if (committed) {
          onFinalRef.current?.(committed);
        }
      };

      recognitionRef.current = rec;
      rec.start();
      return true;
    } catch (err) {
      setIsListening(false);
      setError(err instanceof Error ? err.message : 'Unable to start microphone recognition.');
      return false;
    }
  }, [isSecure, language, stopSpeaking]);

  const resumeListening = useCallback(() => {
    const saved = pausedBufferRef.current;
    return startListening(saved);
  }, [startListening]);

  // Android / mobile background interruption recovery + online/offline awareness
  useEffect(() => {
    const handleBackground = () => {
      if (document.visibilityState === 'hidden') {
        abortingRef.current = true;
        pausingRef.current = false;
        pausedBufferRef.current = '';
        setIsPaused(false);
        setInterimTranscript('');
        if (recognitionRef.current) {
          try {
            recognitionRef.current.abort();
          } catch {
            // ignore
          }
          recognitionRef.current = null;
        }
        setIsListening(false);
        try {
          if (typeof window.speechSynthesis !== 'undefined') {
            window.speechSynthesis.cancel();
          }
        } catch {
          // ignore
        }
        setIsSpeaking(false);
      }
    };
    const handlePageHide = () => {
      abortingRef.current = true;
      pausedBufferRef.current = '';
      setInterimTranscript('');
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      setIsListening(false);
      setIsPaused(false);
      try {
        if (typeof window.speechSynthesis !== 'undefined') {
          window.speechSynthesis.cancel();
        }
      } catch {
        // ignore
      }
      setIsSpeaking(false);
    };
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => {
      setIsOnline(false);
      setError('Internet connection lost. Voice recognition paused — reconnect or continue typing offline.');
    };

    document.addEventListener('visibilitychange', handleBackground);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      document.removeEventListener('visibilitychange', handleBackground);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    return () => {
      abortingRef.current = true;
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      try {
        if (typeof window.speechSynthesis !== 'undefined') {
          window.speechSynthesis.cancel();
        }
      } catch {
        // ignore
      }
    };
  }, []);

  const speechLocale = resolveSpeechLocale(language);
  const hasMatchingVoice = voices.some((v) =>
    v.lang.toLowerCase().startsWith(speechLocale.split('-')[0].toLowerCase())
  );

  return {
    isSecure,
    isOnline,
    recognitionSupported,
    synthesisSupported,
    hasMatchingVoice,
    voices,
    selectedVoiceURI: internalVoiceURI,
    setSelectedVoiceURI: setInternalVoiceURI,
    isMuted,
    setIsMuted,
    isListening,
    isPaused,
    isSpeaking,
    interimTranscript,
    error,
    clearError: () => setError(null),
    permissionState,
    requestMicPermission,
    startListening,
    pauseListening,
    resumeListening,
    stopListening,
    abortListening,
    speak,
    stopSpeaking,
  };
}

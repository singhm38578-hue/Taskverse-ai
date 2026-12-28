import { useCallback, useEffect, useRef, useState } from 'react';
import { MeetingAudioEngine, VoiceLanguageCode } from '../types';
import { resolveSpeechLocale } from './useVoiceSpeech';

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
  kind: 'audioinput' | 'audiooutput';
}

export interface PlaybackRequest {
  id: string;
  speakerId: string;
  speakerName: string;
  text: string;
  language: VoiceLanguageCode;
  audioBase64?: string;
  mimeType?: string;
  preferEngine: 'gemini_tts' | 'browser_tts';
  onStart?: (engineUsed: MeetingAudioEngine) => void;
  onEnd?: () => void;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function useMeetingAudio() {
  const [devices, setDevices] = useState<MediaDeviceOption[]>([]);
  const [selectedInputId, setSelectedInputId] = useState<string>('');
  const [selectedOutputId, setSelectedOutputId] = useState<string>('');
  const [sinkIdSupported, setSinkIdSupported] = useState(false);

  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [screenSharing, setScreenSharing] = useState(false);
  const [screenError, setScreenError] = useState<string | null>(null);
  const [screenSupported, setScreenSupported] = useState(false);

  const [micLevel, setMicLevel] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);
  const [activeEngineUsed, setActiveEngineUsed] = useState<MeetingAudioEngine | null>(null);
  const [queueLength, setQueueLength] = useState(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeAudioElRef = useRef<HTMLAudioElement | null>(null);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const rafOutputRef = useRef<number | null>(null);
  const queueRef = useRef<PlaybackRequest[]>([]);
  const playingRef = useRef(false);
  const cancelledGenRef = useRef(0);

  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const rafMicRef = useRef<number | null>(null);

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const filtered: MediaDeviceOption[] = list
        .filter((d) => d.kind === 'audioinput' || d.kind === 'audiooutput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          kind: d.kind as 'audioinput' | 'audiooutput',
          label:
            d.label ||
            (d.kind === 'audioinput' ? `Microphone ${idx + 1}` : `Speaker ${idx + 1}`),
        }));
      setDevices(filtered);
    } catch {
      // ignore enumeration errors before permission
    }
  }, []);

  useEffect(() => {
    setScreenSupported(
      typeof navigator !== 'undefined' &&
        typeof navigator.mediaDevices?.getDisplayMedia === 'function'
    );
    const testEl = typeof document !== 'undefined' ? document.createElement('audio') : null;
    setSinkIdSupported(Boolean(testEl && 'setSinkId' in testEl));
    void refreshDevices();
    if (navigator.mediaDevices?.addEventListener) {
      const handler = () => void refreshDevices();
      navigator.mediaDevices.addEventListener('devicechange', handler);
      return () => navigator.mediaDevices.removeEventListener('devicechange', handler);
    }
  }, [refreshDevices]);

  const stopOutputMeter = useCallback(() => {
    if (rafOutputRef.current !== null) {
      cancelAnimationFrame(rafOutputRef.current);
      rafOutputRef.current = null;
    }
    setOutputLevel(0);
  }, []);

  const cleanupCurrentPlaybackNodes = useCallback(() => {
    stopOutputMeter();
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.stop();
        activeSourceRef.current.disconnect();
      } catch {
        // already stopped
      }
      activeSourceRef.current = null;
    }
    if (activeAudioElRef.current) {
      try {
        activeAudioElRef.current.pause();
        activeAudioElRef.current.src = '';
      } catch {
        // ignore
      }
      activeAudioElRef.current = null;
    }
    if (activeObjectUrlRef.current) {
      try {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      } catch {
        // ignore
      }
      activeObjectUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, [stopOutputMeter]);

  /**
   * Instant barge-in / interrupt: stops current audio playback and clears queued turns.
   */
  const interrupt = useCallback(() => {
    cancelledGenRef.current += 1;
    queueRef.current = [];
    setQueueLength(0);
    playingRef.current = false;
    cleanupCurrentPlaybackNodes();
    setActiveSpeakerId(null);
    setActiveEngineUsed(null);
  }, [cleanupCurrentPlaybackNodes]);

  const ensureAudioContext = useCallback(() => {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new Ctor();
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => undefined);
    }
    return audioCtxRef.current;
  }, []);

  const playNextRef = useRef<() => void>(() => undefined);

  const playGeminiWav = useCallback(
    async (req: PlaybackRequest, gen: number): Promise<boolean> => {
      if (!req.audioBase64) return false;
      const mime = req.mimeType || 'audio/wav';
      const buffer = base64ToArrayBuffer(req.audioBase64);

      // Prefer HTMLAudioElement + Web Audio Analyser when user picked a custom speaker device via setSinkId
      const ctx = ensureAudioContext();
      if (!ctx) return false;

      if (selectedOutputId && sinkIdSupported) {
        try {
          const blob = new Blob([buffer], { type: mime });
          const url = URL.createObjectURL(blob);
          activeObjectUrlRef.current = url;
          const el = new Audio(url);
          activeAudioElRef.current = el;
          const sinkEl = el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
          if (sinkEl.setSinkId) {
            await sinkEl.setSinkId(selectedOutputId);
          }

          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          const srcNode = ctx.createMediaElementSource(el);
          srcNode.connect(analyser);
          analyser.connect(ctx.destination);
          const data = new Uint8Array(analyser.fftSize);

          const tick = () => {
            if (cancelledGenRef.current !== gen) return;
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) {
              const v = (data[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.min(1, Math.sqrt(sum / data.length) * 3.4);
            setOutputLevel(rms);
            rafOutputRef.current = requestAnimationFrame(tick);
          };

          await new Promise<void>((resolve, reject) => {
            el.onplay = () => {
              if (cancelledGenRef.current !== gen) return resolve();
              setActiveSpeakerId(req.speakerId);
              setActiveEngineUsed('gemini_tts');
              req.onStart?.('gemini_tts');
              rafOutputRef.current = requestAnimationFrame(tick);
            };
            el.onended = () => resolve();
            el.onerror = () => reject(new Error('Audio element playback failed'));
            el.play().catch(reject);
          });
          stopOutputMeter();
          return true;
        } catch {
          cleanupCurrentPlaybackNodes();
          // fall through to AudioBufferSourceNode playback
        }
      }

      // Default path: decode WAV into AudioBuffer + AnalyserNode for sample-accurate RMS amplitude sync
      const decoded = await ctx.decodeAudioData(buffer.slice(0));
      if (cancelledGenRef.current !== gen) return true;

      const source = ctx.createBufferSource();
      source.buffer = decoded;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      activeSourceRef.current = source;

      const data = new Uint8Array(analyser.fftSize);
      const tick = () => {
        if (cancelledGenRef.current !== gen) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.min(1, Math.sqrt(sum / data.length) * 3.8);
        setOutputLevel(rms);
        rafOutputRef.current = requestAnimationFrame(tick);
      };

      await new Promise<void>((resolve) => {
        source.onended = () => resolve();
        setActiveSpeakerId(req.speakerId);
        setActiveEngineUsed('gemini_tts');
        req.onStart?.('gemini_tts');
        source.start(0);
        rafOutputRef.current = requestAnimationFrame(tick);
      });
      stopOutputMeter();
      activeSourceRef.current = null;
      return true;
    },
    [cleanupCurrentPlaybackNodes, ensureAudioContext, selectedOutputId, sinkIdSupported, stopOutputMeter]
  );

  const playBrowserSpeech = useCallback(
    async (req: PlaybackRequest, gen: number): Promise<boolean> => {
      if (
        typeof window === 'undefined' ||
        typeof window.speechSynthesis === 'undefined' ||
        typeof SpeechSynthesisUtterance === 'undefined'
      ) {
        return false;
      }

      const clean = req.text.replace(/[*_`#>]+/g, '').trim();
      if (!clean) return false;

      // Approximate cadence animation (honestly labeled as approximate — NOT waveform-synced!)
      let phase = 0;
      const startCadence = () => {
        const tick = () => {
          if (cancelledGenRef.current !== gen) return;
          phase += 0.28;
          const wave = Math.max(0.08, Math.min(0.85, 0.42 + Math.sin(phase) * 0.28 + Math.sin(phase * 2.3) * 0.16));
          setOutputLevel(wave);
          rafOutputRef.current = requestAnimationFrame(tick);
        };
        rafOutputRef.current = requestAnimationFrame(tick);
      };

      await new Promise<void>((resolve) => {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(clean);
          const locale = resolveSpeechLocale(req.language);
          utter.lang = locale;
          const voices = window.speechSynthesis.getVoices() || [];
          const exact = voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase());
          const prefix = voices.find((v) =>
            v.lang.toLowerCase().startsWith(locale.split('-')[0].toLowerCase())
          );
          if (exact) utter.voice = exact;
          else if (prefix) utter.voice = prefix;

          // Distinct slight pitch shift per agent ID so speakers sound differentiated on fallback
          let hash = 0;
          for (let i = 0; i < req.speakerId.length; i += 1) {
            hash = (hash * 31 + req.speakerId.charCodeAt(i)) >>> 0;
          }
          utter.pitch = req.speakerId === 'manager' ? 0.98 : 0.9 + (hash % 5) * 0.06;
          utter.rate = 1.0;

          utter.onstart = () => {
            if (cancelledGenRef.current !== gen) return resolve();
            setActiveSpeakerId(req.speakerId);
            setActiveEngineUsed('browser_tts');
            req.onStart?.('browser_tts');
            startCadence();
          };
          utter.onend = () => resolve();
          utter.onerror = () => resolve();
          window.speechSynthesis.speak(utter);
        } catch {
          resolve();
        }
      });

      stopOutputMeter();
      return true;
    },
    [stopOutputMeter]
  );

  const playNext = useCallback(async () => {
    if (playingRef.current) return;
    const next = queueRef.current.shift();
    setQueueLength(queueRef.current.length);
    if (!next) {
      setActiveSpeakerId(null);
      setActiveEngineUsed(null);
      return;
    }

    playingRef.current = true;
    const gen = cancelledGenRef.current;

    try {
      let played = false;
      if (next.preferEngine === 'gemini_tts' && next.audioBase64) {
        try {
          played = await playGeminiWav(next, gen);
        } catch {
          played = false;
        }
      }
      if (!played && cancelledGenRef.current === gen) {
        played = await playBrowserSpeech(next, gen);
      }
      if (!played && cancelledGenRef.current === gen) {
        next.onStart?.('text_only');
      }
    } finally {
      if (cancelledGenRef.current === gen) {
        next.onEnd?.();
      }
      playingRef.current = false;
      cleanupCurrentPlaybackNodes();
      if (cancelledGenRef.current === gen) {
        if (queueRef.current.length > 0) {
          void playNextRef.current();
        } else {
          setActiveSpeakerId(null);
          setActiveEngineUsed(null);
        }
      }
    }
  }, [cleanupCurrentPlaybackNodes, playBrowserSpeech, playGeminiWav]);

  playNextRef.current = playNext;

  const enqueueSpeech = useCallback((req: PlaybackRequest) => {
    queueRef.current.push(req);
    setQueueLength(queueRef.current.length);
    if (!playingRef.current) {
      void playNextRef.current();
    }
  }, []);

  // Real microphone VU meter (runs only while mic is actively ON in the meeting room)
  const startMicMeter = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return false;
    try {
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: selectedInputId
          ? { deviceId: { exact: selectedInputId }, echoCancellation: true, noiseSuppression: true }
          : { echoCancellation: true, noiseSuppression: true },
      });
      micStreamRef.current = stream;
      await refreshDevices();

      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return true;
      const ctx = new Ctor();
      micCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const tick = () => {
        if (!micStreamRef.current) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        setMicLevel(Math.min(1, Math.sqrt(sum / data.length) * 4.2));
        rafMicRef.current = requestAnimationFrame(tick);
      };
      rafMicRef.current = requestAnimationFrame(tick);
      return true;
    } catch {
      return false;
    }
  }, [refreshDevices, selectedInputId]);

  const stopMicMeter = useCallback(() => {
    if (rafMicRef.current !== null) {
      cancelAnimationFrame(rafMicRef.current);
      rafMicRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (micCtxRef.current) {
      micCtxRef.current.close().catch(() => undefined);
      micCtxRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const toggleCamera = useCallback(async () => {
    setCameraError(null);
    if (cameraOn && cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      setCameraStream(null);
      setCameraOn(false);
      return false;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API is not supported in this browser.');
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      setCameraStream(stream);
      setCameraOn(true);
      await refreshDevices();
      return true;
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError('Camera permission denied. Allow camera access in browser settings.');
      } else if (name === 'NotFoundError') {
        setCameraError('No camera device detected on this device.');
      } else {
        setCameraError(`Unable to start camera (${name || 'error'}).`);
      }
      return false;
    }
  }, [cameraOn, cameraStream, refreshDevices]);

  const stopCamera = useCallback(() => {
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
    }
    setCameraStream(null);
    setCameraOn(false);
  }, [cameraStream]);

  const toggleScreenShare = useCallback(async () => {
    setScreenError(null);
    if (screenSharing && screenStream) {
      screenStream.getTracks().forEach((t) => t.stop());
      setScreenStream(null);
      setScreenSharing(false);
      return false;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setScreenError('Screen sharing is not supported in this browser (e.g., some mobile browsers).');
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const [track] = stream.getVideoTracks();
      if (track) {
        track.onended = () => {
          setScreenStream(null);
          setScreenSharing(false);
        };
      }
      setScreenStream(stream);
      setScreenSharing(true);
      return true;
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name !== 'NotAllowedError' && name !== 'AbortError') {
        setScreenError(`Screen share error (${name || 'unknown'}).`);
      }
      return false;
    }
  }, [screenSharing, screenStream]);

  const stopScreenShare = useCallback(() => {
    if (screenStream) {
      screenStream.getTracks().forEach((t) => t.stop());
    }
    setScreenStream(null);
    setScreenSharing(false);
  }, [screenStream]);

  // Clean up all media tracks and audio contexts on unmount
  useEffect(() => {
    return () => {
      cancelledGenRef.current += 1;
      cleanupCurrentPlaybackNodes();
      stopMicMeter();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, [cleanupCurrentPlaybackNodes, stopMicMeter]);

  useEffect(() => {
    return () => {
      cameraStream?.getTracks().forEach((t) => t.stop());
    };
  }, [cameraStream]);

  useEffect(() => {
    return () => {
      screenStream?.getTracks().forEach((t) => t.stop());
    };
  }, [screenStream]);

  return {
    devices,
    inputDevices: devices.filter((d) => d.kind === 'audioinput'),
    outputDevices: devices.filter((d) => d.kind === 'audiooutput'),
    selectedInputId,
    setSelectedInputId,
    selectedOutputId,
    setSelectedOutputId,
    sinkIdSupported,
    refreshDevices,
    cameraStream,
    cameraOn,
    cameraError,
    toggleCamera,
    stopCamera,
    screenStream,
    screenSharing,
    screenError,
    screenSupported,
    toggleScreenShare,
    stopScreenShare,
    micLevel,
    startMicMeter,
    stopMicMeter,
    outputLevel,
    activeSpeakerId,
    activeEngineUsed,
    queueLength,
    enqueueSpeech,
    interrupt,
  };
}

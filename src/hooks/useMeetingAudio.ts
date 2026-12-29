import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  const [micError, setMicError] = useState<string | null>(null);
  const [outputLevel, setOutputLevel] = useState(0);
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);
  const [activeEngineUsed, setActiveEngineUsed] = useState<MeetingAudioEngine | null>(null);
  const [queueLength, setQueueLength] = useState(0);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeAudioElRef = useRef<HTMLAudioElement | null>(null);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const activeWatchdogRef = useRef<number | null>(null);
  const activeResolveRef = useRef<(() => void) | null>(null);
  const rafOutputRef = useRef<number | null>(null);
  const queueRef = useRef<PlaybackRequest[]>([]);
  const playingRef = useRef(false);
  const cancelledGenRef = useRef(0);

  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const rafMicRef = useRef<number | null>(null);
  const lastOutputEmitAtRef = useRef(0);
  const lastOutputLevelRef = useRef(0);
  const lastMicEmitAtRef = useRef(0);
  const lastMicLevelRef = useRef(0);

  const emitOutputLevel = useCallback((next: number) => {
    const now = performance.now();
    if (now - lastOutputEmitAtRef.current < 55) return;
    if (Math.abs(next - lastOutputLevelRef.current) < 0.035) return;
    lastOutputEmitAtRef.current = now;
    lastOutputLevelRef.current = next;
    setOutputLevel(next);
  }, []);

  const emitMicLevel = useCallback((next: number) => {
    const now = performance.now();
    if (now - lastMicEmitAtRef.current < 55) return;
    if (Math.abs(next - lastMicLevelRef.current) < 0.035) return;
    lastMicEmitAtRef.current = now;
    lastMicLevelRef.current = next;
    setMicLevel(next);
  }, []);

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
    lastOutputEmitAtRef.current = 0;
    lastOutputLevelRef.current = 0;
    setOutputLevel(0);
  }, []);

  const cleanupCurrentPlaybackNodes = useCallback(() => {
    stopOutputMeter();
    if (activeWatchdogRef.current !== null) {
      window.clearTimeout(activeWatchdogRef.current);
      activeWatchdogRef.current = null;
    }
    if (activeResolveRef.current) {
      const done = activeResolveRef.current;
      activeResolveRef.current = null;
      try {
        done();
      } catch {
        // ignore
      }
    }
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.onended = null;
        activeSourceRef.current.stop();
        activeSourceRef.current.disconnect();
      } catch {
        // already stopped
      }
      activeSourceRef.current = null;
    }
    if (activeAudioElRef.current) {
      try {
        activeAudioElRef.current.onplay = null;
        activeAudioElRef.current.onended = null;
        activeAudioElRef.current.onerror = null;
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

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new Ctor();
    }
    return audioCtxRef.current;
  }, []);

  /**
   * Must be called inside a direct user gesture (Start Meeting / Send / Mic ON)
   * so Android Chrome and iOS Safari allow later async Gemini TTS playback.
   */
  const unlockAudio = useCallback(async (): Promise<boolean> => {
    setPlaybackError(null);
    const ctx = ensureAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'running') return true;
    try {
      await Promise.race([
        ctx.resume(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
      ]);
      // Play a silent 1-sample buffer to unlock iOS/Android Web Audio reliably
      if ((ctx.state as AudioContextState) === 'running') {
        const silent = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [ensureAudioContext]);

  /**
   * Plays a short, gentle Web Audio tone inside a user click gesture so the user
   * can confirm their speaker/headset output works before joining the meeting.
   */
  const playTestChime = useCallback(async (): Promise<boolean> => {
    setPlaybackError(null);
    const ctx = ensureAudioContext();
    if (!ctx) {
      setPlaybackError('Audio output is not supported in this browser.');
      return false;
    }
    try {
      if ((ctx.state as AudioContextState) !== 'running') {
        await Promise.race([
          ctx.resume(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
        ]);
      }
      if ((ctx.state as AudioContextState) !== 'running') {
        setPlaybackError('Browser blocked audio output. Tap the button again or check sound settings.');
        return false;
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.14); // E5
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
      return true;
    } catch {
      setPlaybackError('Could not play test tone. Check your device volume and output device.');
      return false;
    }
  }, [ensureAudioContext]);

  const playNextRef = useRef<() => void>(() => undefined);

  const playViaHtmlAudio = useCallback(
    async (req: PlaybackRequest, buffer: ArrayBuffer, mime: string, gen: number): Promise<boolean> => {
      const blob = new Blob([buffer], { type: mime });
      const url = URL.createObjectURL(blob);
      activeObjectUrlRef.current = url;
      const el = new Audio(url);
      el.preload = 'auto';
      activeAudioElRef.current = el;

      if (selectedOutputId && sinkIdSupported) {
        try {
          const sinkEl = el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
          if (sinkEl.setSinkId) await sinkEl.setSinkId(selectedOutputId);
        } catch {
          // fallback cleanly to default output device
        }
      }

      // Approximate cadence meter when playing plain HTMLAudioElement (no MediaElementSource deadlock)
      let phase = 0;
      const startCadence = () => {
        const tick = () => {
          if (cancelledGenRef.current !== gen) return;
          phase += 0.3;
          const wave = Math.max(0.1, Math.min(0.85, 0.42 + Math.sin(phase) * 0.28 + Math.sin(phase * 2.1) * 0.14));
          emitOutputLevel(wave);
          rafOutputRef.current = requestAnimationFrame(tick);
        };
        rafOutputRef.current = requestAnimationFrame(tick);
      };

      try {
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            activeResolveRef.current = null;
            if (activeWatchdogRef.current !== null) {
              window.clearTimeout(activeWatchdogRef.current);
              activeWatchdogRef.current = null;
            }
            resolve();
          };
          activeResolveRef.current = finish;
          activeWatchdogRef.current = window.setTimeout(finish, 45_000);

          el.onplay = () => {
            if (cancelledGenRef.current !== gen) return finish();
            setPlaybackError(null);
            setActiveSpeakerId(req.speakerId);
            setActiveEngineUsed('gemini_tts');
            req.onStart?.('gemini_tts');
            startCadence();
          };
          el.onloadedmetadata = () => {
            if (Number.isFinite(el.duration) && el.duration > 0) {
              if (activeWatchdogRef.current !== null) window.clearTimeout(activeWatchdogRef.current);
              activeWatchdogRef.current = window.setTimeout(
                finish,
                Math.max(4000, Math.ceil(el.duration * 1000) + 2000)
              );
            }
          };
          el.onended = finish;
          el.onerror = () => {
            if (settled) return;
            settled = true;
            activeResolveRef.current = null;
            reject(new Error('Audio element playback failed'));
          };
          el.play().catch((err) => {
            if (settled) return;
            settled = true;
            activeResolveRef.current = null;
            reject(err);
          });
        });
        stopOutputMeter();
        return true;
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError') {
          setPlaybackError('Audio playback was blocked by your browser. Tap Send or Enable Audio to allow speaker output.');
        }
        stopOutputMeter();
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
        return false;
      }
    },
    [emitOutputLevel, selectedOutputId, sinkIdSupported, stopOutputMeter]
  );

  const playGeminiWav = useCallback(
    async (req: PlaybackRequest, gen: number): Promise<boolean> => {
      if (!req.audioBase64) return false;
      const mime = req.mimeType || 'audio/wav';
      let buffer: ArrayBuffer;
      try {
        buffer = base64ToArrayBuffer(req.audioBase64);
      } catch {
        setPlaybackError('Received invalid audio data from speech synthesis.');
        return false;
      }

      // If user explicitly chose an output speaker device via setSinkId, use HTMLAudioElement
      if (selectedOutputId && sinkIdSupported) {
        const ok = await playViaHtmlAudio(req, buffer, mime, gen);
        if (ok || cancelledGenRef.current !== gen) return true;
      }

      const ctx = ensureAudioContext();
      if (ctx) {
        if (ctx.state === 'suspended') {
          try {
            await Promise.race([
              ctx.resume(),
              new Promise<void>((resolve) => window.setTimeout(resolve, 1000)),
            ]);
          } catch {
            // will fall back to HTMLAudioElement below
          }
        }

        // Only play via Web Audio when AudioContext is genuinely running (prevents infinite silent hang!)
        if (ctx.state === 'running' && cancelledGenRef.current === gen) {
          try {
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
              emitOutputLevel(rms);
              rafOutputRef.current = requestAnimationFrame(tick);
            };

            const maxMs = Math.max(4000, Math.ceil((decoded.duration || 10) * 1000) + 2000);
            await new Promise<void>((resolve) => {
              let settled = false;
              const finish = () => {
                if (settled) return;
                settled = true;
                activeResolveRef.current = null;
                if (activeWatchdogRef.current !== null) {
                  window.clearTimeout(activeWatchdogRef.current);
                  activeWatchdogRef.current = null;
                }
                resolve();
              };
              activeResolveRef.current = finish;
              activeWatchdogRef.current = window.setTimeout(finish, maxMs);
              source.onended = finish;

              setPlaybackError(null);
              setActiveSpeakerId(req.speakerId);
              setActiveEngineUsed('gemini_tts');
              req.onStart?.('gemini_tts');
              source.start(0);
              rafOutputRef.current = requestAnimationFrame(tick);
            });
            stopOutputMeter();
            activeSourceRef.current = null;
            return true;
          } catch {
            stopOutputMeter();
            activeSourceRef.current = null;
            // fall through to HTMLAudioElement
          }
        }
      }

      if (cancelledGenRef.current !== gen) return true;
      // Fallback: HTMLAudioElement works reliably even when Web Audio decode/context fails
      return playViaHtmlAudio(req, buffer, mime, gen);
    },
    [emitOutputLevel, ensureAudioContext, playViaHtmlAudio, selectedOutputId, sinkIdSupported, stopOutputMeter]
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
          emitOutputLevel(wave);
          rafOutputRef.current = requestAnimationFrame(tick);
        };
        rafOutputRef.current = requestAnimationFrame(tick);
      };

      const maxMs = Math.max(6000, Math.min(45_000, clean.length * 110 + 4000));
      let didPlay = false;

      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          activeResolveRef.current = null;
          if (activeWatchdogRef.current !== null) {
            window.clearTimeout(activeWatchdogRef.current);
            activeWatchdogRef.current = null;
          }
          resolve();
        };
        activeResolveRef.current = finish;
        activeWatchdogRef.current = window.setTimeout(finish, maxMs);

        try {
          window.speechSynthesis.cancel();
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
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
            if (cancelledGenRef.current !== gen) return finish();
            didPlay = true;
            setPlaybackError(null);
            setActiveSpeakerId(req.speakerId);
            setActiveEngineUsed('browser_tts');
            req.onStart?.('browser_tts');
            startCadence();
          };
          utter.onend = finish;
          utter.onerror = (evt) => {
            if (evt.error === 'not-allowed') {
              setPlaybackError('Speaker playback blocked by browser. Click inside the page and try again.');
            }
            finish();
          };
          window.speechSynthesis.speak(utter);
        } catch {
          finish();
        }
      });

      stopOutputMeter();
      return didPlay;
    },
    [emitOutputLevel, stopOutputMeter]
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

  // Real microphone VU meter (runs only while mic is actively ON or during pre-meeting mic test)
  const startMicMeter = useCallback(async () => {
    setMicError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicError('This browser cannot access your microphone. Use Chrome, Edge, or Safari, or type your messages instead.');
      return false;
    }
    try {
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: selectedInputId
            ? { deviceId: { exact: selectedInputId }, echoCancellation: true, noiseSuppression: true }
            : { echoCancellation: true, noiseSuppression: true },
        });
      } catch (exactErr) {
        const errName = exactErr instanceof Error ? exactErr.name : '';
        if (selectedInputId && (errName === 'OverconstrainedError' || errName === 'NotFoundError')) {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
          });
        } else {
          throw exactErr;
        }
      }
      micStreamRef.current = stream;
      await refreshDevices();

      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return true;
      const ctx = new Ctor();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => undefined);
      }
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
        emitMicLevel(Math.min(1, Math.sqrt(sum / data.length) * 4.2));
        rafMicRef.current = requestAnimationFrame(tick);
      };
      rafMicRef.current = requestAnimationFrame(tick);
      return true;
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicError(
          'Microphone permission was denied. Allow Microphone access in your browser settings (on Android Chrome: tap the lock/tune icon in the address bar → Permissions → Microphone → Allow).'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setMicError('No microphone was found on this device. Connect a microphone or headset, or use text chat.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setMicError('Your microphone is being used by another app. Close other calls/recorders and try again.');
      } else {
        setMicError(`Could not access microphone (${name || 'error'}). Check browser permissions and try again.`);
      }
      return false;
    }
  }, [emitMicLevel, refreshDevices, selectedInputId]);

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
    lastMicEmitAtRef.current = 0;
    lastMicLevelRef.current = 0;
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

  const clearMicError = useCallback(() => setMicError(null), []);
  const clearPlaybackError = useCallback(() => setPlaybackError(null), []);
  const inputDevices = useMemo(() => devices.filter((d) => d.kind === 'audioinput'), [devices]);
  const outputDevices = useMemo(() => devices.filter((d) => d.kind === 'audiooutput'), [devices]);

  return useMemo(
    () => ({
      devices,
      inputDevices,
      outputDevices,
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
      micError,
      clearMicError,
      startMicMeter,
      stopMicMeter,
      outputLevel,
      activeSpeakerId,
      activeEngineUsed,
      queueLength,
      playbackError,
      clearPlaybackError,
      unlockAudio,
      playTestChime,
      enqueueSpeech,
      interrupt,
    }),
    [
      activeEngineUsed,
      activeSpeakerId,
      cameraError,
      cameraOn,
      cameraStream,
      clearMicError,
      clearPlaybackError,
      devices,
      enqueueSpeech,
      inputDevices,
      interrupt,
      micError,
      micLevel,
      outputDevices,
      outputLevel,
      playTestChime,
      playbackError,
      queueLength,
      refreshDevices,
      screenError,
      screenSharing,
      screenStream,
      screenSupported,
      selectedInputId,
      selectedOutputId,
      sinkIdSupported,
      startMicMeter,
      stopCamera,
      stopMicMeter,
      stopScreenShare,
      toggleCamera,
      toggleScreenShare,
      unlockAudio,
    ]
  );
}

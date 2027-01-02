import React from 'react';
import {
  AlertCircle,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneOff,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { useRealtimeRtc } from '../lib/realtimeRtcClient';

function formatCallDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const CALL_STATUS_LABELS: Record<string, string> = {
  calling: 'Calling…',
  ringing: 'Ringing…',
  connected: 'Connected',
  reconnecting: 'Reconnecting…',
  declined: 'Declined',
  missed: 'Missed call',
  ended: 'Call ended',
  failed: 'Connection failed',
};

export function GlobalVoiceCallBar() {
  const {
    incomingCall,
    activeCall,
    self,
    callMuted,
    speakerOn,
    callDurationSec,
    mediaError,
    iceConfig,
    clearMediaError,
    acceptCall,
    rejectCall,
    endCall,
    toggleCallMute,
    toggleSpeaker,
  } = useRealtimeRtc();

  const isCaller = Boolean(activeCall && self && activeCall.callerUid === self.uid);
  const peerName = activeCall ? (isCaller ? activeCall.calleeName : activeCall.callerName) : '';
  const peerEmail = activeCall ? (isCaller ? activeCall.calleeEmail : activeCall.callerEmail) : '';
  const peerMuted = activeCall
    ? isCaller
      ? activeCall.calleeMuted
      : activeCall.callerMuted
    : false;

  if (!incomingCall && !activeCall && !mediaError) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 pointer-events-none px-3 pb-3 sm:px-6 sm:pb-5 flex flex-col items-end gap-3">
      {/* Dismissible media/permission alert */}
      {mediaError && (
        <div
          role="alert"
          className="pointer-events-auto w-full max-w-md rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-[#1B160B] px-4 py-3 text-sm text-amber-900 dark:text-amber-100 shadow-lg flex items-start gap-3"
        >
          <AlertCircle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-semibold">Audio / Camera Notice</p>
            <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-200">{mediaError}</p>
          </div>
          <button
            type="button"
            onClick={clearMediaError}
            aria-label="Dismiss audio notice"
            className="min-h-[40px] min-w-[40px] -mr-2 -mt-1 inline-flex items-center justify-center rounded-lg text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Incoming Direct Voice Call */}
      {incomingCall && (
        <div
          role="dialog"
          aria-live="assertive"
          aria-label={`Incoming voice call from ${incomingCall.callerName}`}
          className="pointer-events-auto w-full max-w-md rounded-2xl border border-emerald-300 dark:border-emerald-700/70 bg-white dark:bg-[#0F1629] p-4 sm:p-5 shadow-2xl space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="h-11 w-11 shrink-0 rounded-full bg-emerald-600 text-white flex items-center justify-center">
              <PhoneCall className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Incoming Voice Call
              </p>
              <p className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                {incomingCall.callerName}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {incomingCall.callerEmail}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => void acceptCall(incomingCall.id)}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold px-4 py-2.5 transition-colors cursor-pointer"
            >
              <Phone className="h-4 w-4" />
              Accept
            </button>
            <button
              type="button"
              onClick={() => void rejectCall(incomingCall.id)}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold px-4 py-2.5 transition-colors cursor-pointer"
            >
              <PhoneOff className="h-4 w-4" />
              Reject
            </button>
          </div>
        </div>
      )}

      {/* Active Direct Voice Call Bar */}
      {activeCall && (
        <div
          role="region"
          aria-label="Active voice call"
          className="pointer-events-auto w-full max-w-2xl rounded-2xl border border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#0D1426] p-4 shadow-2xl space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 shrink-0 rounded-full bg-violet-600 text-white flex items-center justify-center text-sm font-semibold">
                {(peerName || '?').slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {peerName || 'Workspace Member'}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>{CALL_STATUS_LABELS[activeCall.status] || activeCall.status}</span>
                  {activeCall.status === 'connected' && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span>{formatCallDuration(callDurationSec)}</span>
                    </>
                  )}
                  {peerMuted && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span>Peer muted</span>
                    </>
                  )}
                  {peerEmail && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600 hidden sm:inline">·</span>
                      <span className="truncate hidden sm:inline max-w-[180px] text-slate-500 dark:text-slate-400">
                        {peerEmail}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void toggleCallMute()}
                aria-label={callMuted ? 'Unmute microphone' : 'Mute microphone'}
                className={`min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  callMuted
                    ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200'
                    : 'border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#131C33] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1A2542]'
                }`}
              >
                {callMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span>{callMuted ? 'Muted' : 'Mute'}</span>
              </button>

              <button
                type="button"
                onClick={toggleSpeaker}
                aria-label={speakerOn ? 'Mute speaker' : 'Enable speaker'}
                className={`min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  !speakerOn
                    ? 'border-slate-400 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    : 'border-slate-300 dark:border-[#2A3856] bg-white dark:bg-[#131C33] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1A2542]'
                }`}
              >
                {speakerOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                <span className="hidden sm:inline">{speakerOn ? 'Speaker' : 'Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => void endCall(activeCall.id)}
                className="min-h-[44px] px-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <PhoneOff className="h-4 w-4" />
                End Call
              </button>
            </div>
          </div>

          {activeCall.status === 'reconnecting' && !iceConfig.turnConfigured && (
            <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300 border-t border-slate-200 dark:border-[#1E2942] pt-2">
              <Wifi className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Trying to reconnect over peer-to-peer WebRTC (public STUN only). Strict mobile/corporate networks may need optional TURN relay credentials configured by your admin.
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

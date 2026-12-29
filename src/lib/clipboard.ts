export interface ClipboardCopyResult {
  ok: boolean;
  method: 'clipboard_api' | 'exec_command' | 'failed';
  error?: string;
}

/**
 * Copies the complete text to the clipboard using navigator.clipboard when
 * available, with a reliable off-screen textarea + execCommand('copy') fallback
 * for Android Chrome WebViews, restricted iframes, and older browsers.
 */
export async function copyTextToClipboard(rawText: string): Promise<ClipboardCopyResult> {
  const text = typeof rawText === 'string' ? rawText : String(rawText ?? '');
  if (!text.length) {
    return { ok: false, method: 'failed', error: 'Nothing to copy yet.' };
  }

  // Primary path: async Clipboard API in secure contexts
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function' &&
    (typeof window === 'undefined' || window.isSecureContext !== false)
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true, method: 'clipboard_api' };
    } catch {
      // Fall through to execCommand fallback (common on Android WebView / iframe permissions)
    }
  }

  // Fallback path: temporary off-screen readonly textarea + execCommand('copy')
  if (typeof document !== 'undefined' && document.body) {
    const prevFocused = document.activeElement as HTMLElement | null;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.setAttribute('aria-hidden', 'true');
    // Keep font-size >= 16px to prevent iOS/Android auto-zoom and keep selectable
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    textarea.style.opacity = '0';
    textarea.style.fontSize = '16px';
    textarea.style.pointerEvents = 'none';

    try {
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const copied = document.execCommand('copy');
      if (copied) {
        return { ok: true, method: 'exec_command' };
      }
    } catch {
      // Fall through to honest failure
    } finally {
      if (textarea.parentNode) {
        textarea.parentNode.removeChild(textarea);
      }
      if (prevFocused && typeof prevFocused.focus === 'function') {
        try {
          prevFocused.focus({ preventScroll: true });
        } catch {
          // ignore focus restore failure
        }
      }
    }
  }

  return {
    ok: false,
    method: 'failed',
    error: 'Clipboard access was blocked by the browser. Please select the text and copy manually.',
  };
}

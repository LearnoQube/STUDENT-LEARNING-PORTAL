import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Trash2,
  X,
  XCircle
} from 'lucide-react';
import '../styles/DialogBanner.css';

const DialogContext = createContext(null);

let toastIdCounter = 0;

function inferAlertVariant(message) {
  const text = String(message || '').toLowerCase();
  if (
    text.includes('error') ||
    text.includes('fail') ||
    text.includes('invalid') ||
    text.includes('must be logged in') ||
    text.includes('not allowed')
  ) {
    return 'error';
  }
  if (
    text.includes('please ') ||
    text.includes('must provide') ||
    text.includes('select at least') ||
    text.includes('required') ||
    text.includes('warning')
  ) {
    return 'warning';
  }
  if (
    text.includes('success') ||
    text.includes('saved') ||
    text.includes('updated') ||
    text.includes('deleted') ||
    text.includes('removed') ||
    text.includes('reset') ||
    text.includes('imported') ||
    text.includes('created') ||
    text.includes('uploaded') ||
    text.includes('published')
  ) {
    return 'success';
  }
  return 'info';
}

function getDefaultToastTitle(variant) {
  switch (variant) {
    case 'success':
      return 'Success';
    case 'error':
      return 'Something Went Wrong';
    case 'warning':
      return 'Heads Up';
    default:
      return 'Notice';
  }
}

function normalizeConfirmOptions(optionsOrMessage) {
  if (typeof optionsOrMessage === 'string') {
    const message = optionsOrMessage;
    const lower = message.toLowerCase();

    if (lower.includes('delete') || lower.includes('remove') || lower.includes('reset')) {
      const isReset = lower.includes('reset');
      let title = isReset ? 'Reset Confirmation' : 'Delete Confirmation';
      if (lower.includes('quiz')) title = 'Delete Quiz?';
      else if (lower.includes('video')) title = lower.includes('selected') ? 'Delete Selected Videos?' : 'Delete Video?';
      else if (lower.includes('material')) title = 'Delete Material?';
      else if (lower.includes('live class')) title = 'Delete Live Class?';
      else if (lower.includes('student')) title = isReset ? 'Reset Student Attempt?' : 'Remove Student?';
      else if (lower.includes('attempt')) title = 'Delete Attempt?';

      return {
        title,
        message,
        confirmText: isReset ? 'Yes, Reset' : lower.includes('remove') ? 'Yes, Remove' : 'Yes, Delete',
        cancelText: 'Cancel',
        variant: 'danger'
      };
    }

    if (lower.includes('unpublish')) {
      return {
        title: 'Unpublish Quiz?',
        message,
        confirmText: 'Unpublish',
        cancelText: 'Cancel',
        variant: 'warning'
      };
    }

    if (lower.includes('publish')) {
      return {
        title: 'Publish Quiz?',
        message,
        confirmText: 'Publish',
        cancelText: 'Cancel',
        variant: 'success'
      };
    }

    if (lower.includes('enable')) {
      return {
        title: 'Enable for All Students?',
        message,
        confirmText: 'Enable Quiz',
        cancelText: 'Cancel',
        variant: 'info'
      };
    }

    return {
      title: 'Please Confirm',
      message,
      confirmText: 'Confirm',
      cancelText: 'Cancel',
      variant: 'info'
    };
  }

  return {
    title: optionsOrMessage?.title || 'Please Confirm',
    message: optionsOrMessage?.message || '',
    confirmText: optionsOrMessage?.confirmText || 'Confirm',
    cancelText: optionsOrMessage?.cancelText || 'Cancel',
    variant: optionsOrMessage?.variant || 'info'
  };
}

function renderVariantIcon(variant, size = 24) {
  switch (variant) {
    case 'danger':
      return <Trash2 size={size} strokeWidth={2} />;
    case 'error':
      return <XCircle size={size} strokeWidth={2} />;
    case 'warning':
      return <AlertTriangle size={size} strokeWidth={2} />;
    case 'success':
      return <CheckCircle2 size={size} strokeWidth={2} />;
    default:
      return <Info size={size} strokeWidth={2} />;
  }
}

export const DialogProvider = ({ children }) => {
  const [confirmState, setConfirmState] = useState(null);
  const [toasts, setToasts] = useState([]);
  const confirmResolverRef = useRef(null);
  const cancelBtnRef = useRef(null);
  const confirmBtnRef = useRef(null);
  const previousFocusRef = useRef(null);
  const timersRef = useRef(new Map());

  const dismissToast = useCallback((id) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }

    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, closing: true } : t)));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 220);
  }, []);

  const showAlert = useCallback(
    (optionsOrMessage, explicitVariant) => {
      const isObj = typeof optionsOrMessage === 'object' && optionsOrMessage !== null;
      const message = isObj ? optionsOrMessage.message : String(optionsOrMessage ?? '');
      const variant = explicitVariant || (isObj && optionsOrMessage.variant) || inferAlertVariant(message);
      const title = (isObj && optionsOrMessage.title) || getDefaultToastTitle(variant);
      const duration =
        (isObj && optionsOrMessage.duration) ||
        (variant === 'error' || variant === 'warning' ? 5200 : 4000);

      const id = ++toastIdCounter;
      const toast = { id, title, message, variant, duration, closing: false };

      setToasts((prev) => [...prev.slice(-3), toast]);

      const timer = setTimeout(() => {
        dismissToast(id);
      }, duration);
      timersRef.current.set(id, timer);

      return id;
    },
    [dismissToast]
  );

  const closeConfirm = useCallback((result) => {
    const resolver = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setConfirmState(null);

    if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
      try {
        previousFocusRef.current.focus();
      } catch {
        // Element may have unmounted
      }
      previousFocusRef.current = null;
    }

    if (resolver) {
      resolver(Boolean(result));
    }
  }, []);

  const showConfirm = useCallback((optionsOrMessage) => {
    const normalized = normalizeConfirmOptions(optionsOrMessage);

    // If another confirm is somehow open, resolve it as cancelled first
    if (confirmResolverRef.current) {
      confirmResolverRef.current(false);
    }

    previousFocusRef.current = document.activeElement;

    return new Promise((resolve) => {
      confirmResolverRef.current = resolve;
      setConfirmState(normalized);
    });
  }, []);

  useEffect(() => {
    if (!confirmState) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = setTimeout(() => {
      if (confirmState.variant === 'danger' && cancelBtnRef.current) {
        cancelBtnRef.current.focus();
      } else if (confirmBtnRef.current) {
        confirmBtnRef.current.focus();
      }
    }, 30);

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeConfirm(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [confirmState, closeConfirm]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  return (
    <DialogContext.Provider value={{ showAlert, showConfirm, dismissToast }}>
      {children}

      {typeof document !== 'undefined' &&
        createPortal(
          <>
            {/* Confirmation Modal / Mobile Bottom Sheet */}
            {confirmState && (
              <div
                className="lp-dialog-overlay"
                role="presentation"
                onClick={() => closeConfirm(false)}
              >
                <div
                  className="lp-dialog-card"
                  role="alertdialog"
                  aria-modal="true"
                  aria-labelledby="lp-dialog-title"
                  aria-describedby="lp-dialog-message"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className={`lp-dialog-accent lp-dialog-accent--${confirmState.variant}`} />
                  <div className="lp-dialog-handle" aria-hidden="true" />

                  <button
                    type="button"
                    className="lp-dialog-close"
                    aria-label="Close dialog"
                    onClick={() => closeConfirm(false)}
                  >
                    <X size={18} />
                  </button>

                  <div className="lp-dialog-body">
                    <div className={`lp-dialog-icon lp-dialog-icon--${confirmState.variant}`}>
                      {renderVariantIcon(confirmState.variant, 24)}
                    </div>
                    <div className="lp-dialog-content">
                      <h3 id="lp-dialog-title" className="lp-dialog-title">
                        {confirmState.title}
                      </h3>
                      <p id="lp-dialog-message" className="lp-dialog-message">
                        {confirmState.message}
                      </p>
                    </div>
                  </div>

                  <div className="lp-dialog-footer">
                    <button
                      ref={cancelBtnRef}
                      type="button"
                      className="lp-dialog-btn lp-dialog-btn--cancel"
                      onClick={() => closeConfirm(false)}
                    >
                      {confirmState.cancelText}
                    </button>
                    <button
                      ref={confirmBtnRef}
                      type="button"
                      className={`lp-dialog-btn lp-dialog-btn--${confirmState.variant}`}
                      onClick={() => closeConfirm(true)}
                    >
                      {confirmState.confirmText}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Floating Alert / Toast Banners */}
            {toasts.length > 0 && (
              <div className="lp-toast-stack" aria-live="polite" aria-atomic="true">
                {toasts.map((toast) => (
                  <div
                    key={toast.id}
                    role={toast.variant === 'error' ? 'alert' : 'status'}
                    className={`lp-toast lp-toast--${toast.variant}${toast.closing ? ' lp-toast--closing' : ''}`}
                  >
                    <div className="lp-toast-icon">
                      {renderVariantIcon(toast.variant, 18)}
                    </div>
                    <div className="lp-toast-content">
                      <h4 className="lp-toast-title">{toast.title}</h4>
                      <p className="lp-toast-message">{toast.message}</p>
                    </div>
                    <button
                      type="button"
                      className="lp-toast-close"
                      aria-label="Dismiss notification"
                      onClick={() => dismissToast(toast.id)}
                    >
                      <X size={16} />
                    </button>
                    <div className="lp-toast-progress" aria-hidden="true">
                      <div
                        className="lp-toast-progress-bar"
                        style={{ animationDuration: `${toast.duration}ms` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>,
          document.body
        )}
    </DialogContext.Provider>
  );
};

export const useDialog = () => {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error('useDialog must be used within a DialogProvider');
  }
  return ctx;
};

import React from 'react';
import { CheckCircle2, AlertTriangle, Clock, Info, X } from 'lucide-react';

export type ActionFeedbackStatus = 'success' | 'error' | 'pending' | 'info';

export interface ActionFeedbackState {
  status: ActionFeedbackStatus;
  message: string;
}

interface ActionFeedbackProps {
  feedback: ActionFeedbackState | null;
  onDismiss?: () => void;
  testId?: string;
  compact?: boolean;
  className?: string;
}

/**
 * Reusable inline Action Feedback component (V6.5).
 * Always rendered immediately beside or below the clicked action button —
 * NEVER scrolls the page to the top and keeps important financial error messages
 * visible until the user retries or dismisses them.
 */
export const ActionFeedback: React.FC<ActionFeedbackProps> = ({
  feedback,
  onDismiss,
  testId,
  compact = false,
  className = '',
}) => {
  if (!feedback || !feedback.message) return null;

  const styles: Record<ActionFeedbackStatus, string> = {
    success: 'bg-emerald-50 border-emerald-300 text-emerald-950',
    error: 'bg-rose-50 border-rose-300 text-rose-950',
    pending: 'bg-amber-50 border-amber-300 text-amber-950',
    info: 'bg-blue-50 border-blue-300 text-blue-950',
  };

  const Icon =
    feedback.status === 'success'
      ? CheckCircle2
      : feedback.status === 'error'
      ? AlertTriangle
      : feedback.status === 'pending'
      ? Clock
      : Info;

  const iconColor: Record<ActionFeedbackStatus, string> = {
    success: 'text-emerald-600',
    error: 'text-rose-600',
    pending: 'text-amber-600',
    info: 'text-blue-600',
  };

  return (
    <div
      role={feedback.status === 'error' ? 'alert' : 'status'}
      aria-live={feedback.status === 'error' ? 'assertive' : 'polite'}
      data-testid={testId || 'inline-action-feedback'}
      data-feedback-status={feedback.status}
      className={`rounded-xl border font-bold flex items-start justify-between gap-2 ${
        compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2.5 text-xs'
      } ${styles[feedback.status]} ${className}`}
    >
      <div className="flex items-start gap-2 min-w-0">
        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor[feedback.status]}`} />
        <span className="leading-snug break-words">{feedback.message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="p-0.5 rounded-md hover:bg-black/10 shrink-0 opacity-70 hover:opacity-100"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

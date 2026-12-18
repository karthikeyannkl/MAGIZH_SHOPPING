import React, { useState, useEffect, useCallback } from 'react';
import { Bell, ChevronRight, X, CheckCircle2, Clock } from 'lucide-react';

export interface ReferralCommissionAlert {
  notification_id: number;
  idempotency_key: string;
  source_event_id: string;
  source_event_type: string;
  recipient_member_id: string;
  blocking_member_id: string;
  trigger_member_id: string;
  plan_id: string | null;
  plan_name?: string | null;
  upgrade_level: number;
  upline_position: number;
  blocking_upline_position: number;
  message: string;
  is_read: number;
  read_at: string | null;
  created_at: string;
}

interface MgReferralAlertBannerProps {
  memberId: string;
  testIdPrefix?: string;
}

const ALERT_SYNC_EVENT = 'magizh:referral-alerts-updated';

export const MgReferralAlertBanner: React.FC<MgReferralAlertBannerProps> = ({
  memberId,
  testIdPrefix = 'referral-alert',
}) => {
  const [alerts, setAlerts] = useState<ReferralCommissionAlert[]>([]);
  const [openedAlert, setOpenedAlert] = useState<ReferralCommissionAlert | null>(null);
  const [showReadHistory, setShowReadHistory] = useState(false);

  const loadAlerts = useCallback(async () => {
    if (!memberId) return;
    try {
      const res = await fetch(
        `/api/mg/notifications/commission/${encodeURIComponent(memberId)}?limit=30&_t=${Date.now()}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (data.success && Array.isArray(data.notifications)) {
        setAlerts(data.notifications);
      }
    } catch (_) {}
  }, [memberId]);

  useEffect(() => {
    loadAlerts();
    const onSync = () => loadAlerts();
    window.addEventListener(ALERT_SYNC_EVENT, onSync);
    return () => window.removeEventListener(ALERT_SYNC_EVENT, onSync);
  }, [loadAlerts]);

  const unreadAlerts = alerts.filter((a) => !Number(a.is_read));
  const readAlerts = alerts.filter((a) => Boolean(Number(a.is_read)));

  // ONLY when the member actually clicks to open an alert detail, mark it READ in SQLite!
  const handleOpenAlert = async (alert: ReferralCommissionAlert) => {
    setOpenedAlert(alert);

    if (!Number(alert.is_read)) {
      const nowIso = new Date().toISOString();
      // Immediately reflect read state in UI (stops pulse animation & decrements unread count)
      setAlerts((prev) =>
        prev.map((item) =>
          item.notification_id === alert.notification_id
            ? { ...item, is_read: 1, read_at: nowIso }
            : item
        )
      );
      setOpenedAlert({ ...alert, is_read: 1, read_at: nowIso });

      try {
        await fetch('/api/mg/notifications/commission/mark-read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            memberId,
            notificationIds: [alert.notification_id],
          }),
        });
        window.dispatchEvent(new CustomEvent(ALERT_SYNC_EVENT));
      } catch (_) {}
    }
  };

  if (alerts.length === 0) return null;

  const hasUnread = unreadAlerts.length > 0;

  return (
    <>
      {hasUnread ? (
        <div
          data-testid={`${testIdPrefix}-unread-card`}
          className="mg-referral-alert-pulse rounded-3xl border-2 border-red-500 bg-gradient-to-br from-red-50 via-white to-rose-50 p-4 sm:p-5 space-y-3 transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                data-testid={`${testIdPrefix}-animated-bell`}
                className="w-9 h-9 rounded-2xl bg-red-600 text-white flex items-center justify-center shadow-md shrink-0"
              >
                <Bell className="w-5 h-5 mg-referral-bell-ring" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-red-700">
                    REFERRAL ALERT
                  </h3>
                  <span
                    data-testid={`${testIdPrefix}-unread-count`}
                    className="px-2.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black shadow-xs"
                  >
                    {unreadAlerts.length} Unread
                  </span>
                </div>
                <p className="text-[11px] text-red-900/80 font-semibold">
                  Tap Pending Member ID to view full details
                </p>
              </div>
            </div>
          </div>

          {/* Compact list showing ONLY the Pending Member ID (full Tamil message opens on click) */}
          <div className="space-y-2" data-testid={`${testIdPrefix}-compact-list`}>
            {unreadAlerts.map((alert) => (
              <button
                key={alert.notification_id}
                type="button"
                data-testid={`${testIdPrefix}-item-${alert.notification_id}`}
                onClick={() => handleOpenAlert(alert)}
                className="w-full text-left flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl bg-white hover:bg-red-50/70 border border-red-200 shadow-2xs transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-600 shrink-0" />
                  <span className="text-xs font-bold text-gray-700 shrink-0">Pending Member ID:</span>
                  <span
                    data-testid={`${testIdPrefix}-pending-mid-${alert.notification_id}`}
                    className="font-mono text-xs sm:text-sm font-black text-red-700 truncate"
                  >
                    {alert.blocking_member_id}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-red-100 text-red-800 text-[10px] font-black shrink-0">
                  <span>View</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        /* Once ALL alerts are read, animation & red glow stop immediately; read items stay calmly accessible without pulsing */
        <div
          data-testid={`${testIdPrefix}-read-calm-bar`}
          className="rounded-2xl border border-cream-300 bg-white px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 text-gray-600 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-bold truncate">
              Referral Alerts — All Read ({readAlerts.length})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowReadHistory((v) => !v)}
            className="text-[11px] font-black text-darkbrown-800 hover:underline shrink-0"
          >
            {showReadHistory ? 'Hide History' : 'View History'}
          </button>
        </div>
      )}

      {/* Calm non-animated read history list when toggled */}
      {!hasUnread && showReadHistory && readAlerts.length > 0 && (
        <div className="rounded-2xl border border-cream-200 bg-cream-50/70 p-3 space-y-1.5 text-xs">
          {readAlerts.slice(0, 10).map((alert) => (
            <button
              key={alert.notification_id}
              type="button"
              onClick={() => handleOpenAlert(alert)}
              className="w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white hover:bg-cream-50 border border-cream-200"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono font-bold text-darkbrown-900">{alert.blocking_member_id}</span>
                <span className="text-[10px] text-gray-500">
                  • Read {alert.read_at ? new Date(alert.read_at).toLocaleDateString('en-IN') : ''}
                </span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            </button>
          ))}
        </div>
      )}

      {/* FULL TAMIL NOTIFICATION DETAIL MODAL */}
      {openedAlert && (
        <div
          data-testid={`${testIdPrefix}-detail-modal`}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          onClick={() => setOpenedAlert(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full border-2 border-red-200 shadow-2xl p-5 sm:p-6 space-y-4 my-auto text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-red-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center shrink-0">
                  <Bell className="w-5 h-5" />
                </span>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-red-700 block">
                    REFERRAL ALERT
                  </span>
                  <h4 className="text-sm sm:text-base font-black text-darkbrown-900">
                    Pending Member ID: <span className="font-mono text-red-700">{openedAlert.blocking_member_id}</span>
                  </h4>
                </div>
              </div>
              <button
                type="button"
                data-testid={`${testIdPrefix}-close-modal-btn`}
                onClick={() => setOpenedAlert(null)}
                className="p-1.5 rounded-xl bg-cream-100 hover:bg-cream-200 text-darkbrown-900"
                aria-label="Close alert"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-red-50/70 border border-red-200 space-y-2">
              <p
                data-testid={`${testIdPrefix}-full-tamil-message`}
                className="text-xs sm:text-sm font-bold text-darkbrown-900 leading-relaxed break-words"
              >
                {openedAlert.message}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-600 bg-cream-50 px-3.5 py-2.5 rounded-2xl border border-cream-200">
              <span>
                {openedAlert.plan_name ? `${openedAlert.plan_name} • ` : ''}
                {openedAlert.upgrade_level >= 2
                  ? `Internal Level ${openedAlert.upgrade_level} Upgrade`
                  : 'Plan Upgrade'}
              </span>
              <span className="inline-flex items-center gap-1 text-gray-500">
                <Clock className="w-3.5 h-3.5" />
                <span>{new Date(openedAlert.created_at).toLocaleString('en-IN')}</span>
              </span>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Marked as Read</span>
              </span>
              <button
                type="button"
                onClick={() => setOpenedAlert(null)}
                className="px-5 py-2 rounded-xl bg-darkbrown-900 hover:bg-black text-white font-black text-xs"
              >
                OK, Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

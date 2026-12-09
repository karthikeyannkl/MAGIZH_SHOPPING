import React, { useState, useEffect } from 'react';
import {
  Package,
  Clock,
  CheckCircle2,
  Truck,
  RotateCcw,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  MapPin,
  Coins,
  XCircle,
  ExternalLink,
} from 'lucide-react';
import { StorageService, subscribe } from '../../services/storage';
import {
  creditOrderCompletionReward,
  processOrderCancellationReversal,
} from '../../services/rewardsEngine';
import { Order, OrderStatus, User } from '../../types';

interface OrderHistoryAndTrackingProps {
  onContinueShopping: () => void;
  selectedOrderId?: string;
}

interface TrackingStage {
  id: string;
  label: string;
  description: string;
}

const TRACKING_STAGES: TrackingStage[] = [
  { id: 'confirmed', label: 'Order Confirmed', description: 'Order registered' },
  { id: 'payment_verified', label: 'Payment Verified', description: 'Payment confirmed' },
  { id: 'processing', label: 'Processing & Packed', description: 'Packed for delivery' },
  { id: 'delivery', label: 'Shipped & In Transit', description: 'Out for delivery' },
  { id: 'delivered', label: 'Delivered', description: 'Delivered safely' },
];

function getStageIndex(order: Order): number {
  if (order.orderStatus === 'Cancelled') return -1;
  if (order.orderStatus === 'Delivered' || order.orderStatus === 'Completed') return 4;
  if (order.orderStatus === 'Shipped' || order.orderStatus === 'Out for Delivery') return 3;
  if (order.orderStatus === 'Processing' || order.orderStatus === 'Packed') return 2;
  if (order.paymentStatus === 'Paid' || (order.paymentStatus as any) === 'VERIFIED') return 1;
  return 0; // Confirmed
}

export const OrderHistoryAndTracking: React.FC<OrderHistoryAndTrackingProps> = ({
  onContinueShopping,
  selectedOrderId,
}) => {
  const currentUser: User = StorageService.getCurrentUser();
  const mgStatus = StorageService.getCachedMgStatus();
  const canonicalMemberId = String(
    (mgStatus?.isMgMember && mgStatus?.memberId) ||
    (currentUser as any)?.memberId ||
    (/^MG\d{5}$/i.test(currentUser?.customerCode || '') ? currentUser.customerCode : '')
  ).trim().toUpperCase();

  // Strictly match ONLY orders belonging to this authenticated Member ID / Customer ID — NEVER by mobile number!
  const isUserOrder = (o: Order) => {
    if (!o) return false;
    const oMemberId = String((o as any).memberId || '').trim().toUpperCase();
    if (canonicalMemberId && oMemberId) {
      return oMemberId === canonicalMemberId;
    }
    if (o.customerId && o.customerId === currentUser.id) return true;
    if (canonicalMemberId && o.customerId && o.customerId.toUpperCase() === canonicalMemberId) return true;
    return false;
  };

  const [orders, setOrders] = useState<Order[]>(
    StorageService.getOrders().filter(isUserOrder)
  );
  const [expandedOrderId, setExpandedOrderId] = useState<string>(
    selectedOrderId || ''
  );
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const fetchCustomerOrders = async () => {
    if (!currentUser.id || currentUser.isGuest) return;
    try {
      const qs = new URLSearchParams();
      qs.set('customerId', currentUser.id);
      if (canonicalMemberId) qs.set('memberId', canonicalMemberId);
      qs.set('_t', String(Date.now()));
      const url = `/api/orders?${qs.toString()}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.orders)) {
          // Authoritatively replace with this single Member ID's backend orders (never mix localStorage from another Member ID!)
          const matched = data.orders
            .filter(isUserOrder)
            .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          StorageService.setOrders(matched);
          setOrders(matched);
          if (!expandedOrderId && matched.length > 0) {
            setExpandedOrderId(matched[0].id);
          }
        }
      }
    } catch (err) {
      console.warn('Failed to fetch customer orders from backend', err);
    }
  };

  useEffect(() => {
    fetchCustomerOrders();
    const unsub = subscribe('ordersChanged', () => {
      const updated = StorageService.getOrders().filter(isUserOrder);
      setOrders(updated);
      if (!expandedOrderId && updated.length > 0) {
        setExpandedOrderId(updated[0].id);
      }
    });
    return () => unsub();
  }, [currentUser.id, canonicalMemberId]);

  const getStatusBadge = (status: OrderStatus) => {
    switch (status) {
      case 'Completed':
      case 'Delivered':
        return 'bg-emerald-100 text-emerald-800 border-emerald-300';
      case 'Shipped':
      case 'Out for Delivery':
        return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'Confirmed':
      case 'Processing':
      case 'Packed':
        return 'bg-amber-100 text-amber-800 border-amber-300';
      case 'Cancelled':
      case 'Refunded':
        return 'bg-red-100 text-red-800 border-red-300';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-300';
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-4 pb-28 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-cream-300 pb-3">
        <div>
          <h1 className="text-lg sm:text-2xl font-black text-darkbrown-900">
            Order History & Tracking
          </h1>
          <p className="text-xs text-gray-500">
            Track package delivery timelines and rewards status
          </p>
        </div>
        <button
          onClick={onContinueShopping}
          className="text-xs font-bold text-magizh-800 hover:underline"
        >
          Explore Catalog
        </button>
      </div>

      {actionNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-2xl text-xs font-bold text-emerald-900 flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{actionNotice}</span>
        </div>
      )}

      {orders.length === 0 ? (
        <div className="bg-white rounded-3xl border border-cream-300 p-8 text-center space-y-3">
          <Package className="w-12 h-12 text-gray-300 mx-auto" />
          <h3 className="text-sm font-bold text-darkbrown-900">No orders placed yet</h3>
          <p className="text-xs text-gray-500">Your completed purchases will appear here with live tracking.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const isExpanded = expandedOrderId === order.id;
            const currentStageIdx = getStageIndex(order);
            const isCancelled = order.orderStatus === 'Cancelled';

            return (
              <div
                key={order.id}
                className="bg-white rounded-3xl border border-cream-300 overflow-hidden shadow-2xs hover:shadow-soft transition-all"
              >
                {/* Order Summary Strip */}
                <div
                  onClick={() => setExpandedOrderId(isExpanded ? '' : order.id)}
                  className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 cursor-pointer bg-cream-50/50 hover:bg-cream-100/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-magizh-100 text-magizh-800 flex items-center justify-center shrink-0">
                      <Package className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-xs sm:text-sm text-darkbrown-900">
                          {order.orderNumber}
                        </span>
                        <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${getStatusBadge(order.orderStatus)}`}>
                          {order.orderStatus}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        Placed on {new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} &bull; {order.items.length} items
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <span className="text-xs font-black text-magizh-900 block">
                        ₹{order.finalPayableAmount}
                      </span>
                      {order.coinsRedeemed > 0 && (
                        <span className="text-[10px] text-mgcoin-700 font-bold">
                          -₹{order.coinsRedeemed} MG Coins
                        </span>
                      )}
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="w-5 h-5 text-gray-400" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-gray-400" />
                    )}
                  </div>
                </div>

                {/* Expanded Details */}
                {isExpanded && (
                  <div className="p-4 sm:p-6 border-t border-cream-200 space-y-6 animate-in fade-in">
                    {/* Live Tracking Visual Stepper (Synchronized with Admin) */}
                    {isCancelled ? (
                      <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-xs text-rose-900 flex items-center gap-3">
                        <XCircle className="w-6 h-6 text-rose-600 shrink-0" />
                        <div>
                          <span className="font-black text-sm block text-rose-950">Order Cancelled by Magizh Store</span>
                          <p className="text-[11px] text-rose-800 mt-0.5">
                            This order was cancelled by Administrator. Any redeemed MG coins have been reversed back into your wallet balance.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-cream-50/80 p-4 rounded-2xl border border-cream-200">
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-xs font-extrabold text-darkbrown-900 uppercase tracking-tight flex items-center gap-1.5">
                            <Truck className="w-4 h-4 text-magizh-800" />
                            <span>Live Order &amp; Delivery Tracking</span>
                          </h4>
                          <span className="text-[11px] font-bold text-magizh-800 bg-white px-2.5 py-0.5 rounded-full border border-cream-300">
                            Current Status: {order.orderStatus}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 text-center text-[10px]">
                          {TRACKING_STAGES.map((stg, idx) => {
                            const isDone = currentStageIdx >= idx;
                            const isCurrent = currentStageIdx === idx;

                            return (
                              <div key={stg.id} className="flex flex-col items-center">
                                <div
                                  className={`w-7 h-7 rounded-full flex items-center justify-center font-bold mb-1 transition-all ${
                                    isDone
                                      ? 'bg-magizh-800 text-white shadow-sm'
                                      : 'bg-cream-200 text-gray-400'
                                  } ${isCurrent ? 'ring-4 ring-magizh-300 scale-110 font-black' : ''}`}
                                >
                                  {isDone ? '✓' : idx + 1}
                                </div>
                                <span
                                  className={`leading-tight block ${
                                    isCurrent
                                      ? 'font-black text-magizh-900'
                                      : isDone
                                      ? 'font-bold text-darkbrown-800'
                                      : 'text-gray-400'
                                  }`}
                                >
                                  {stg.label}
                                </span>
                                <span className="text-[9px] text-gray-400 hidden sm:block mt-0.5">
                                  {stg.description}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Items Purchased */}
                    <div>
                      <h4 className="text-xs font-extrabold text-darkbrown-900 uppercase tracking-tight mb-2">
                        Items in this Order
                      </h4>
                      <div className="space-y-2">
                        {order.items.map((it, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between p-2.5 bg-cream-50/50 rounded-xl border border-cream-200 text-xs"
                          >
                            <div className="flex items-center gap-2.5">
                              <img
                                src={it.image}
                                alt={it.name}
                                className="w-10 h-10 object-cover rounded-lg bg-white shrink-0"
                              />
                              <div>
                                <span className="font-bold text-darkbrown-900 block truncate max-w-xs">
                                  {it.name}
                                </span>
                                <span className="text-[11px] text-gray-500">
                                  Pack: {it.variantWeight} &bull; Qty: {it.quantity}
                                </span>
                              </div>
                            </div>
                            <span className="font-black text-darkbrown-800">
                              ₹{it.total}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Shipping & Payment Meta */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div className="p-3 bg-cream-50 rounded-xl border border-cream-200">
                        <span className="font-bold text-darkbrown-900 block mb-1">
                          Delivery Address:
                        </span>
                        <p className="text-gray-700">{order.shippingAddress.name} ({order.shippingAddress.phone})</p>
                        <p className="text-gray-600">{order.shippingAddress.addressLine}</p>
                        <p className="text-gray-600">{order.shippingAddress.district} - {order.shippingAddress.pinCode}</p>
                      </div>

                      <div className="p-3 bg-cream-50 rounded-xl border border-cream-200">
                        <span className="font-bold text-darkbrown-900 block mb-1">
                          Payment Breakdown:
                        </span>
                        <div className="space-y-1 text-[11px] text-gray-600">
                          <div className="flex justify-between">
                            <span>Merchandise Subtotal:</span>
                            <span className="font-bold">₹{order.merchandiseSubtotal}</span>
                          </div>
                          {(order as any).shoppingCashUsed > 0 && (
                            <div className="flex justify-between text-emerald-700 font-bold">
                              <span>Shopping Cash (Products Only):</span>
                              <span>-₹{(order as any).shoppingCashUsed}</span>
                            </div>
                          )}
                          {order.coinsRedeemed > 0 && (
                            <div className="flex justify-between text-amber-700 font-bold">
                              <span>MG Coins Discount:</span>
                              <span>-₹{order.coinsRedeemed}</span>
                            </div>
                          )}
                          <div className="flex justify-between">
                            <span>Delivery Charge (Separate):</span>
                            <span className="font-bold">{order.deliveryCharge > 0 ? `₹${order.deliveryCharge}` : 'FREE'}</span>
                          </div>
                          <div className="flex justify-between text-darkbrown-900 font-black pt-1 border-t border-cream-300">
                            <span>Final Payable ({order.paymentMethod}):</span>
                            <span className="text-magizh-900">₹{order.finalPayableAmount}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Reward Coins Status */}
                    <div className="p-3 bg-mgcoin-50 border border-mgcoin-200 rounded-xl flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <Coins className="w-5 h-5 text-mgcoin-600 shrink-0" />
                        <div>
                          <span className="font-bold text-mgcoin-900">
                            Reward: {order.rewardCoinsEarned} MG Coins
                          </span>
                          <p className="text-[10px] text-darkbrown-700">
                            {order.rewardCoinsCredited
                              ? '✓ Successfully credited into customer wallet upon order completion'
                              : 'Pending delivery completion'}
                          </p>
                        </div>
                      </div>

                      <span className={`text-[10px] font-black px-2 py-0.5 rounded ${
                        order.rewardCoinsCredited ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {order.rewardCoinsCredited ? 'Credited' : 'Pending'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

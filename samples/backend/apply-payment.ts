// Excerpt from GrillSpot (private repo). Trimmed for this case study.
//
// Marks an order as paid after Paystack confirms a charge. Used by BOTH the
// payment webhook and the "verify payment" call the browser makes after
// checkout, so the two can never disagree.
//
// Safe to run any number of times for the same payment (idempotent): the
// UPDATE only matches an order that isn't paid yet, so if the webhook and
// verify-payment arrive at the same moment, only one of them changes it.
//
// (The caller has already checked the webhook signature and found which
// order the Paystack payment reference belongs to.)

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

// ---------------------------------------------------------------------------
// The rule: what to do with a successful charge (pure, no database)

export interface PayableOrder {
  status: string;
  payment_status: string;
  total_kobo: number;
}

export interface SuccessfulCharge {
  amount: number; // kobo, as Paystack reports it
  currency: string;
}

export type PaymentDecision =
  | "mark_paid" // update the order to paid
  | "already_paid" // nothing to do (webhook + verify both arrived, or a resend)
  | "amount_mismatch" // money doesn't match what we asked for — don't trust it
  | "not_payable"; // order is past payment (e.g. refunded) — leave it alone

/**
 * The single rule both the webhook and verify-payment use.
 *
 * A `cancelled` order that is still unpaid is revived to `paid`: that
 * happens when the auto-cancel job ran while the customer was still in the
 * Paystack popup. Their money was taken, so the restaurant should get the
 * order rather than us keeping the money for nothing.
 */
export function decidePayment(order: PayableOrder, charge: SuccessfulCharge): PaymentDecision {
  if (order.payment_status === "paid") return "already_paid";
  // Only an order that hasn't been paid (or whose earlier attempt failed)
  // can become paid — never a refunded one.
  if (order.payment_status !== "pending" && order.payment_status !== "failed") {
    return "not_payable";
  }
  if (charge.currency !== "NGN" || charge.amount !== order.total_kobo) return "amount_mismatch";
  if (order.status === "pending_payment" || order.status === "cancelled") return "mark_paid";
  return "not_payable";
}

// ---------------------------------------------------------------------------
// Applying the rule to the database

export interface ConfirmedCharge {
  orderId: string;
  amount: number;
  currency: string;
  paidAt: string | null;
}

export interface PaymentResult {
  decision: PaymentDecision | "order_not_found";
  order: { id: string; status: string; payment_status: string } | null;
}

export async function applySuccessfulCharge(
  admin: SupabaseClient,
  charge: ConfirmedCharge,
): Promise<PaymentResult> {
  const { data: order, error } = await admin
    .from("orders")
    .select("id,status,payment_status,total_kobo")
    .eq("id", charge.orderId)
    .maybeSingle();
  if (error) throw new Error(`order lookup failed: ${error.message}`);
  if (!order) return { decision: "order_not_found", order: null };

  const decision = decidePayment(order, { amount: charge.amount, currency: charge.currency });
  if (decision !== "mark_paid") {
    if (decision === "amount_mismatch") {
      console.error(
        `payment: amount/currency mismatch for order ${order.id}: got ${charge.amount} ${charge.currency}, expected ${order.total_kobo} NGN`,
      );
    }
    return { decision, order };
  }

  const { data: updated, error: updateError } = await admin
    .from("orders")
    .update({
      status: "paid",
      payment_status: "paid",
      paid_at: charge.paidAt ?? new Date().toISOString(),
    })
    .eq("id", order.id)
    .in("payment_status", ["pending", "failed"]) // the idempotency guard
    .select("id,status,payment_status")
    .maybeSingle();
  if (updateError) throw new Error(`order update failed: ${updateError.message}`);

  if (!updated) {
    // Someone else (the other function) got there first.
    const { data: current } = await admin
      .from("orders")
      .select("id,status,payment_status")
      .eq("id", order.id)
      .single();
    return { decision: "already_paid", order: current };
  }
  return { decision: "mark_paid", order: updated };
}

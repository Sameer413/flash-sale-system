# Subscription Flow Documentation

This document provides a comprehensive guide to the subscription integration flow, including API endpoints, webhook handling, and common use cases.

## Table of Contents

1. [Overview](#overview)
2. [Subscription Lifecycle](#subscription-lifecycle)
3. [API Endpoints](#api-endpoints)
4. [Webhook Events](#webhook-events)
5. [Common Flows](#common-flows)
6. [Error Handling](#error-handling)
7. [Testing](#testing)

## Overview

The subscription system integrates with Stripe to handle recurring billing. It supports:
- Creating new subscriptions
- Upgrading/downgrading plans
- Canceling subscriptions (immediate or at period end)
- Reactivating canceled subscriptions
- Automatic renewal handling
- Payment history tracking

## Subscription Lifecycle

### States

A subscription can be in one of the following states:

- **ACTIVE**: Subscription is active and billing normally
- **TRIALING**: Subscription is in trial period
- **PAST_DUE**: Payment failed, subscription is past due
- **CANCELED**: Subscription has been canceled
- **INACTIVE**: Subscription is inactive (no active subscription)

### Plans

Available subscription plans:
- **FREE**: Free tier (default)
- **BASIC**: Basic subscription plan
- **PRO**: Pro subscription plan

## API Endpoints

All endpoints require JWT authentication via the `Authorization: Bearer <token>` header.

### 1. Create Subscription Checkout Session

**Endpoint:** `POST /billing/checkout-session`

**Description:** Creates a Stripe checkout session for a new subscription.

**Request Body:**
```json
{
  "priceId": "price_xxxxx"  // Stripe price ID for the plan
}
```

**Response:**
```json
{
  "success": true,
  "message": "Checkout session created successfully",
  "data": {
    "checkoutUrl": "https://checkout.stripe.com/...",
    "sessionId": "cs_test_xxxxx"
  }
}
```

**Flow:**
1. User selects a plan in the frontend
2. Frontend calls this endpoint with the Stripe price ID
3. Backend creates a Stripe checkout session
4. Frontend redirects user to `checkoutUrl`
5. User completes payment on Stripe
6. Stripe sends webhook events to update subscription status

### 2. Get Current Subscription

**Endpoint:** `GET /billing/subscription`

**Description:** Retrieves the current user's subscription information.

**Response:**
```json
{
  "success": true,
  "message": "Subscription retrieved successfully",
  "data": {
    "id": "uuid",
    "plan": "pro",
    "status": "active",
    "currentPeriodStart": "2024-01-01T00:00:00Z",
    "currentPeriodEnd": "2024-02-01T00:00:00Z",
    "providerSubscriptionId": "sub_xxxxx",
    "createdAt": "2024-01-01T00:00:00Z",
    "updatedAt": "2024-01-01T00:00:00Z"
  }
}
```

### 3. Update Subscription Plan

**Endpoint:** `PATCH /billing/subscription`

**Description:** Upgrades or downgrades the subscription plan. The difference is prorated automatically.

**Request Body:**
```json
{
  "plan": "pro",              // New plan enum value
  "priceId": "price_xxxxx"    // Stripe price ID for the new plan
}
```

**Response:**
```json
{
  "success": true,
  "message": "Subscription updated successfully",
  "data": {
    "subscription": { /* Stripe subscription object */ },
    "plan": "pro"
  }
}
```

**Notes:**
- The change takes effect immediately
- Stripe automatically prorates the difference
- An invoice is generated for the prorated amount
- The subscription period remains the same

### 4. Cancel Subscription

**Endpoint:** `DELETE /billing/subscription`

**Description:** Cancels the subscription. Can be immediate or at period end.

**Request Body:**
```json
{
  "immediately": false  // Optional, defaults to false
}
```

**Response:**
```json
{
  "success": true,
  "message": "Subscription will be canceled at period end"
}
```

**Options:**
- `immediately: false` (default): Subscription remains active until the end of the current billing period
- `immediately: true`: Subscription is canceled immediately and access is revoked

### 5. Reactivate Subscription

**Endpoint:** `POST /billing/subscription/reactivate`

**Description:** Reactivates a subscription that was scheduled for cancellation.

**Response:**
```json
{
  "success": true,
  "message": "Subscription reactivated successfully",
  "data": { /* Subscription object */ }
}
```

**Note:** Only works if subscription was canceled with `immediately: false` and hasn't reached the period end yet.

### 6. Get Payment History

**Endpoint:** `GET /billing/payments`

**Description:** Retrieves the user's payment history.

**Response:**
```json
{
  "success": true,
  "message": "Payments retrieved successfully",
  "data": [
    {
      "id": "uuid",
      "amount": "29.99",
      "currency": "usd",
      "status": "succeeded",
      "description": "Subscription renewal",
      "createdAt": "2024-01-01T00:00:00Z"
    }
  ]
}
```

### 7. Create Billing Portal Session

**Endpoint:** `POST /billing/portal`

**Description:** Creates a Stripe billing portal session for customer self-service.

**Response:**
```json
{
  "success": true,
  "message": "Portal session created successfully",
  "data": {
    "portalUrl": "https://billing.stripe.com/..."
  }
```

**Note:** The billing portal allows users to:
- Update payment methods
- View invoices
- Cancel subscriptions
- Update billing information

## Webhook Events

Stripe sends webhook events to `POST /webhooks/stripe`. The following events are handled:

### 1. checkout.session.completed

**Triggered:** When a checkout session is completed (payment successful).

**Actions:**
- Creates or updates subscription record
- Records payment
- Updates user's Stripe customer ID if needed
- Maps Stripe subscription status to local status

### 2. customer.subscription.created
### 3. customer.subscription.updated

**Triggered:** When a subscription is created or updated (plan change, status change, etc.).

**Actions:**
- Updates subscription plan
- Updates subscription status
- Updates period dates (currentPeriodStart, currentPeriodEnd)
- Syncs with Stripe subscription data

### 4. customer.subscription.deleted

**Triggered:** When a subscription is deleted/canceled.

**Actions:**
- Sets subscription status to CANCELED
- Preserves subscription history

### 5. invoice.payment_succeeded

**Triggered:** When a subscription renewal payment succeeds.

**Actions:**
- Records payment in payment history
- Updates subscription period dates
- Ensures subscription status is ACTIVE

### 6. invoice.payment_failed

**Triggered:** When a subscription renewal payment fails.

**Actions:**
- Updates subscription status to PAST_DUE
- Records failed payment attempt
- Logs error for monitoring

### 7. payment_intent.succeeded

**Triggered:** When a one-time payment succeeds.

**Actions:**
- Records payment in payment history

### 8. payment_intent.payment_failed

**Triggered:** When a one-time payment fails.

**Actions:**
- Records failed payment attempt

### 9. charge.refunded

**Triggered:** When a charge is refunded.

**Actions:**
- Updates payment status to REFUNDED

## Common Flows

### Flow 1: New Subscription

1. User clicks "Subscribe" in frontend
2. Frontend calls `POST /billing/checkout-session` with price ID
3. Backend creates Stripe checkout session
4. Frontend redirects to Stripe checkout
5. User completes payment
6. Stripe sends `checkout.session.completed` webhook
7. Backend creates subscription record
8. User is redirected to success page

### Flow 2: Upgrade Plan

1. User selects new plan in frontend
2. Frontend calls `PATCH /billing/subscription` with new plan and price ID
3. Backend updates Stripe subscription
4. Stripe prorates the difference and creates invoice
5. Stripe sends `customer.subscription.updated` webhook
6. Backend updates local subscription record
7. User immediately has access to new plan features

### Flow 3: Cancel Subscription

1. User clicks "Cancel Subscription"
2. Frontend calls `DELETE /billing/subscription` with `immediately: false`
3. Backend sets `cancel_at_period_end: true` in Stripe
4. Subscription remains active until period end
5. At period end, Stripe sends `customer.subscription.deleted` webhook
6. Backend updates subscription status to CANCELED

### Flow 4: Subscription Renewal

1. Billing period ends
2. Stripe attempts to charge the payment method
3. If successful:
   - Stripe sends `invoice.payment_succeeded` webhook
   - Backend records payment
   - Subscription period dates are updated
4. If failed:
   - Stripe sends `invoice.payment_failed` webhook
   - Backend updates status to PAST_DUE
   - User may lose access to premium features

### Flow 5: Reactivate Canceled Subscription

1. User clicks "Reactivate" before period end
2. Frontend calls `POST /billing/subscription/reactivate`
3. Backend removes `cancel_at_period_end` flag in Stripe
4. Subscription continues normally
5. Backend updates local status to ACTIVE

## Error Handling

### Common Errors

**404 Not Found:**
- Subscription not found when trying to update/cancel
- User doesn't have an active subscription

**400 Bad Request:**
- Invalid price ID
- Invalid plan enum value
- Missing required fields

**500 Internal Server Error:**
- Stripe API errors
- Database errors
- Webhook processing errors

### Error Response Format

```json
{
  "success": false,
  "message": "Error message",
  "error": "Error details"
}
```

## Testing

### Local Development

1. **Use Stripe Test Mode:**
   - Set `STRIPE_SECRET_KEY` to test key (starts with `sk_test_`)
   - Set `STRIPE_WEBHOOK_SECRET` to test webhook secret

2. **Forward Webhooks Locally:**
   ```bash
   stripe listen --forward-to localhost:3000/webhooks/stripe
   ```
   This will give you a webhook signing secret to use in your `.env` file.

3. **Test Cards:**
   - Success: `4242 4242 4242 4242`
   - Decline: `4000 0000 0000 0002`
   - Requires authentication: `4000 0025 0000 3155`

### Testing Subscription Flows

1. **Create Subscription:**
   ```bash
   curl -X POST http://localhost:3000/billing/checkout-session \
     -H "Authorization: Bearer <token>" \
     -H "Content-Type: application/json" \
     -d '{"priceId": "price_test_xxxxx"}'
   ```

2. **Get Subscription:**
   ```bash
   curl -X GET http://localhost:3000/billing/subscription \
     -H "Authorization: Bearer <token>"
   ```

3. **Update Plan:**
   ```bash
   curl -X PATCH http://localhost:3000/billing/subscription \
     -H "Authorization: Bearer <token>" \
     -H "Content-Type: application/json" \
     -d '{"plan": "pro", "priceId": "price_test_xxxxx"}'
   ```

4. **Cancel Subscription:**
   ```bash
   curl -X DELETE http://localhost:3000/billing/subscription \
     -H "Authorization: Bearer <token>" \
     -H "Content-Type: application/json" \
     -d '{"immediately": false}'
   ```

### Webhook Testing

Use Stripe CLI to trigger test events:

```bash
# Test checkout completion
stripe trigger checkout.session.completed

# Test subscription update
stripe trigger customer.subscription.updated

# Test subscription deletion
stripe trigger customer.subscription.deleted

# Test invoice payment
stripe trigger invoice.payment_succeeded
```

## Configuration

### Environment Variables

```env
# Stripe Configuration
STRIPE_SECRET_KEY=sk_test_xxxxx
STRIPE_WEBHOOK_SECRET=whsec_xxxxx

# Price IDs (from Stripe Dashboard)
STRIPE_PRICE_ID_BASIC=price_xxxxx
STRIPE_PRICE_ID_PRO=price_xxxxx

# Frontend URL (for redirects)
FRONTEND_URL=http://localhost:3000
```

### Stripe Dashboard Setup

1. Create products and prices in Stripe Dashboard
2. Configure webhook endpoint: `https://your-domain.com/webhooks/stripe`
3. Select events to listen for:
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_succeeded`
   - `invoice.payment_failed`
   - `payment_intent.succeeded`
   - `payment_intent.payment_failed`
   - `charge.refunded`

## Best Practices

1. **Always verify webhook signatures** - Prevents unauthorized requests
2. **Handle idempotency** - Check if payment/subscription already processed
3. **Log all webhook events** - Helps with debugging and auditing
4. **Update user's Stripe customer ID** - Store it for future operations
5. **Handle edge cases** - Past due, failed payments, etc.
6. **Use metadata** - Store userId in Stripe metadata for easy lookup
7. **Test thoroughly** - Use Stripe test mode and test cards
8. **Monitor webhook delivery** - Check Stripe Dashboard for failed deliveries

## Troubleshooting

### Subscription not updating after webhook

- Check webhook signature verification
- Verify webhook secret is correct
- Check logs for errors
- Ensure userId is in subscription metadata

### Payment not recorded

- Verify `invoice.payment_succeeded` webhook is configured
- Check if payment already exists (idempotency)
- Verify user lookup by userId

### Plan change not reflecting

- Check if `customer.subscription.updated` webhook is received
- Verify price ID mapping in `mapPriceIdToPlan`
- Check subscription status in Stripe Dashboard

## Support

For issues or questions:
1. Check Stripe Dashboard for subscription status
2. Review application logs for errors
3. Verify webhook delivery in Stripe Dashboard
4. Test with Stripe CLI for local debugging

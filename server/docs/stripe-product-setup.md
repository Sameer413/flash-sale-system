# Stripe Product Setup Guide

This guide explains how to set up subscription products in Stripe so they work with the dynamic subscription system.

## Overview

Instead of hardcoding price IDs in environment variables, the system now dynamically fetches subscription plans from Stripe. This allows you to:

- Manage plans from Stripe Dashboard
- Add/remove plans without code changes
- Update pricing without deployments
- Use Stripe metadata for plan configuration

## Setting Up Products in Stripe

### Step 1: Create a Product

1. Go to [Stripe Dashboard](https://dashboard.stripe.com) → **Products**
2. Click **"Add product"**
3. Fill in the product details:
   - **Name**: e.g., "Basic Plan" or "Pro Plan"
   - **Description**: Brief description of the plan
   - **Images**: (Optional) Product images

### Step 2: Add Metadata

In the product settings, add the following **metadata**:

| Key | Value | Description |
|-----|-------|-------------|
| `type` | `subscription` | Required: Identifies this as a subscription product |
| `plan` | `basic`, `pro`, `free`, etc. | Maps to your internal plan enum |
| `features` | `Feature 1, Feature 2, Feature 3` | Comma-separated list of features (optional) |
| `popular` | `true` or `false` | Marks plan as "Most Popular" (optional) |

**Example Metadata:**
```
type: subscription
plan: basic
features: Email support, 5 projects, 10GB storage, Basic analytics
popular: false
```

### Step 3: Create a Price

1. In the product page, click **"Add price"**
2. Configure the price:
   - **Pricing model**: Recurring
   - **Price**: Enter the amount (e.g., $9.99)
   - **Billing period**: Monthly, Yearly, etc.
   - **Currency**: USD (or your preferred currency)

3. Click **"Add price"**

### Step 4: Verify Product Configuration

Your product should have:
- ✅ Active status
- ✅ Metadata with `type: subscription`
- ✅ At least one recurring price
- ✅ `plan` metadata matching your enum values

## Product Examples

### Basic Plan

**Product Details:**
- Name: `Basic Plan`
- Description: `Perfect for individuals getting started`

**Metadata:**
```
type: subscription
plan: basic
features: Email support, 5 projects, 10GB storage, Basic analytics
popular: false
```

**Price:**
- Amount: $9.99
- Interval: Monthly
- Currency: USD

### Pro Plan

**Product Details:**
- Name: `Pro Plan`
- Description: `For professionals who need more power`

**Metadata:**
```
type: subscription
plan: pro
features: Priority support, Unlimited projects, 100GB storage, Advanced analytics, API access, Custom integrations
popular: true
```

**Price:**
- Amount: $29.99
- Interval: Monthly
- Currency: USD

## How It Works

### Backend Flow

1. **API Endpoint**: `GET /billing/plans`
2. **StripeService.getAvailableSubscriptionPlans()**:
   - Fetches all active products from Stripe
   - Filters products with `metadata.type === 'subscription'`
   - Retrieves recurring prices for each product
   - Maps metadata to plan structure
   - Returns formatted plan data

3. **Response Format**:
```json
{
  "success": true,
  "message": "Subscription plans retrieved successfully",
  "data": [
    {
      "productId": "prod_xxxxx",
      "productName": "Basic Plan",
      "productDescription": "Perfect for individuals",
      "priceId": "price_xxxxx",
      "amount": 999,
      "currency": "usd",
      "interval": "month",
      "intervalCount": 1,
      "plan": "basic",
      "features": ["Email support", "5 projects", "10GB storage"],
      "popular": false
    }
  ]
}
```

### Client Flow

1. **Component**: `SubscriptionsPage` calls `useSubscriptionPlans()`
2. **Hook**: Fetches plans from `/billing/plans`
3. **Display**: Renders plans dynamically with:
   - Product name and description
   - Price and billing interval
   - Features from metadata
   - Popular badge if `popular: true`
   - Current plan indicator

## Plan Mapping

The system maps Stripe products to internal plan enums using the `plan` metadata:

- `plan: basic` → `SubscriptionPlan.BASIC`
- `plan: pro` → `SubscriptionPlan.PRO`
- `plan: free` → `SubscriptionPlan.FREE`

If metadata is missing, it falls back to:
- Product name (lowercased, spaces replaced with underscores)
- Default: `basic`

## Best Practices

### 1. Consistent Naming

Use consistent plan names in metadata:
- `basic`, `pro`, `enterprise` (lowercase, no spaces)
- Match your `SubscriptionPlan` enum values

### 2. Feature Lists

Keep feature lists concise:
- Use commas to separate features
- Keep each feature short (1-5 words)
- Order by importance

### 3. Popular Badge

Only mark one plan as `popular: true`:
- Usually the middle-tier plan
- Helps guide user selection

### 4. Multiple Prices

You can have multiple prices per product:
- Monthly and yearly options
- Different currencies
- The system will return all active recurring prices

### 5. Product Organization

Use product names that are user-friendly:
- "Basic Plan" instead of "basic_subscription"
- "Pro Plan" instead of "pro_tier"
- These appear in the UI

## Testing

### Test Mode

1. Create test products in Stripe Test Mode
2. Use test price IDs
3. Test checkout with test cards:
   - Success: `4242 4242 4242 4242`
   - Decline: `4000 0000 0000 0002`

### Verification

1. Call `GET /billing/plans` endpoint
2. Verify all products appear
3. Check metadata is correctly parsed
4. Test subscription checkout flow

## Troubleshooting

### Plans Not Appearing

**Issue**: Plans don't show up in API response

**Solutions**:
1. Check product is **active** in Stripe
2. Verify `metadata.type === 'subscription'`
3. Ensure at least one **recurring price** exists
4. Check price is **active**

### Wrong Plan Mapping

**Issue**: Plan enum doesn't match

**Solutions**:
1. Verify `metadata.plan` matches enum value
2. Check enum values in `SubscriptionPlan`
3. Use lowercase, no spaces in metadata

### Features Not Showing

**Issue**: Features list is empty

**Solutions**:
1. Add `features` metadata to product
2. Use comma-separated format
3. Check metadata is saved in Stripe

### Popular Badge Not Showing

**Issue**: Popular badge doesn't appear

**Solutions**:
1. Set `metadata.popular = 'true'` (string, not boolean)
2. Only one plan should be popular
3. Refresh plans cache

## Migration from Environment Variables

If you're migrating from hardcoded price IDs:

1. **Create products** in Stripe with metadata
2. **Update backend**: Remove `STRIPE_PRICE_ID_*` from env (optional)
3. **Update client**: Remove hardcoded plans array
4. **Test**: Verify plans load dynamically
5. **Deploy**: No code changes needed for future plan updates

## Advanced: Caching

For better performance, consider caching plans:

```typescript
// In StripeService
private plansCache: {
  data: SubscriptionPlan[];
  timestamp: number;
} | null = null;

async getAvailableSubscriptionPlans(useCache = true): Promise<SubscriptionPlan[]> {
  const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
  
  if (useCache && this.plansCache) {
    const age = Date.now() - this.plansCache.timestamp;
    if (age < CACHE_TTL) {
      return this.plansCache.data;
    }
  }
  
  const plans = await this.fetchPlansFromStripe();
  this.plansCache = { data: plans, timestamp: Date.now() };
  return plans;
}
```

## Support

For issues:
1. Check Stripe Dashboard for product configuration
2. Verify metadata is set correctly
3. Test API endpoint directly
4. Check backend logs for errors
5. Review Stripe API documentation

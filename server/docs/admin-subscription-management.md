# Admin Subscription Product Management

This guide explains how to manage subscription products from within the application.

## Accessing the Admin Panel

### Option 1: Admin Page (Recommended)

Navigate to: **`/admin/subscriptions`**

**Requirements:**
- User must be authenticated
- User must have `ADMIN` role

### Option 2: Stripe Dashboard

Navigate to: [Stripe Dashboard → Products](https://dashboard.stripe.com/products)

## Using the Admin Page

### Creating a New Product

1. Go to `/admin/subscriptions`
2. Click **"Create Product"** button
3. Fill in the form:
   - **Product Name**: e.g., "Basic Plan"
   - **Description**: Brief description
   - **Plan Key**: Select from dropdown (basic, pro, free, enterprise)
   - **Amount**: Price in dollars (e.g., 9.99)
   - **Currency**: USD, EUR, or GBP
   - **Billing Interval**: Daily, Weekly, Monthly, or Yearly
   - **Interval Count**: Number of intervals (usually 1)
   - **Features**: Comma-separated list (e.g., "Email support, 5 projects")
   - **Popular**: Check to mark as popular plan
4. Click **"Create Product"**

### Editing a Product

1. Find the product in the list
2. Click **"Edit"** button
3. Update the fields (note: price cannot be changed, create a new price in Stripe)
4. Click **"Update Product"**

### Deleting a Product

1. Find the product in the list
2. Click the **trash icon**
3. Confirm deletion

**Note**: Products are archived (not permanently deleted) in Stripe.

## API Endpoints

### Create Product

**Endpoint**: `POST /admin/stripe/products`

**Request Body**:
```json
{
  "name": "Basic Plan",
  "description": "Perfect for individuals",
  "plan": "basic",
  "amount": 999,
  "currency": "usd",
  "interval": "month",
  "intervalCount": 1,
  "features": ["Email support", "5 projects"],
  "popular": false
}
```

### Update Product

**Endpoint**: `PATCH /admin/stripe/products/:productId`

**Request Body**:
```json
{
  "name": "Updated Name",
  "description": "Updated description",
  "plan": "basic",
  "features": ["Feature 1", "Feature 2"],
  "popular": true
}
```

### Delete Product

**Endpoint**: `DELETE /admin/stripe/products/:productId`

## Permissions

Only users with `ADMIN` role can access these endpoints. The `@Roles(Role.ADMIN)` decorator enforces this.

## Best Practices

1. **Plan Keys**: Use consistent plan keys (basic, pro, free) that match your `SubscriptionPlan` enum
2. **Features**: Keep feature lists concise and comma-separated
3. **Popular Badge**: Only mark one plan as popular
4. **Testing**: Create products in Stripe Test Mode first
5. **Pricing**: Once created, prices cannot be changed. Create new prices in Stripe Dashboard if needed.

## Troubleshooting

### "Unauthorized" Error

- Ensure user has `ADMIN` role
- Check JWT token is valid
- Verify role is set in user entity

### Product Not Appearing

- Check product is active in Stripe
- Verify `metadata.type === 'subscription'`
- Ensure at least one recurring price exists

### Cannot Update Price

- Prices cannot be updated via API
- Create a new price in Stripe Dashboard
- Archive old price if needed

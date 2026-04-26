# Using @CurrentUser() Decorator

## Overview

The `@CurrentUser()` decorator extracts user information from the JWT token in the request. Here are different ways to use it:

## Basic Usage

### Get the entire user object
```typescript
@Post('example')
async someMethod(@CurrentUser() user: any) {
  console.log(user.id);        // User ID
  console.log(user.email);     // User email
  console.log(user.roles);     // User roles
  // ... other user properties
}
```

### Get only the user ID
```typescript
@Post('example')
async someMethod(@CurrentUser('id') userId: string) {
  console.log(userId); // Just the user ID string
}
```

### Get specific user properties
```typescript
@Post('example')
async someMethod(
  @CurrentUser('id') userId: string,
  @CurrentUser('email') userEmail: string,
  @CurrentUser('roles') userRoles: string[],
) {
  // Use individual properties
}
```

## Real Examples from Your Code

### Product Purchase
```typescript
@Post(':id/buy')
async buy(
  @Param('id') id: string,
  @Body('quantity') quantity: number,
  @CurrentUser('id') userId: string, // ✅ Gets logged-in user ID
) {
  const result = await this.productService.buy(userId, id, quantity);
  return this.responseService.success(result, 'Product purchased successfully');
}
```

### Cart Operations
```typescript
@Post('cart/add')
async addToCart(
  @Body() dto: AddToCartDto,
  @CurrentUser('id') userId: string, // ✅ Gets logged-in user ID
) {
  return await this.cartService.addItem(userId, dto.productId, dto.quantity);
}

@Get('cart')
async getCart(@CurrentUser('id') userId: string) {
  return await this.cartService.getByUserId(userId);
}
```

### Order Operations
```typescript
@Post('orders')
async createOrder(
  @Body() dto: CreateOrderDto,
  @CurrentUser('id') userId: string, // ✅ Gets logged-in user ID
) {
  return await this.orderService.create(userId, dto);
}

@Get('orders')
async getMyOrders(@CurrentUser('id') userId: string) {
  return await this.orderService.getByUserId(userId);
}
```

### Profile Operations
```typescript
@Get('profile')
async getProfile(@CurrentUser() user: any) {
  // Return user profile
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    roles: user.roles,
  };
}

@Patch('profile')
async updateProfile(
  @Body() dto: UpdateProfileDto,
  @CurrentUser('id') userId: string,
) {
  return await this.userService.update(userId, dto);
}
```

## Authentication Requirements

### Protected Routes (Default)
```typescript
@Post('protected-endpoint')
async protectedMethod(@CurrentUser('id') userId: string) {
  // This requires authentication by default
  // User must send valid JWT token in Authorization header
}
```

### Public Routes
```typescript
@Public() // ✅ This decorator makes the route public
@Get('public-endpoint')
async publicMethod() {
  // No authentication required
  // @CurrentUser() would not work here
}
```

## Request Headers

To use `@CurrentUser()`, the client must send the JWT token:

```bash
POST /products/123/buy
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
Content-Type: application/json

{
  "quantity": 5
}
```

## Error Handling

### No Token Provided
```typescript
// If no token is provided to a protected route:
// HTTP 401 Unauthorized
{
  "statusCode": 401,
  "message": "Unauthorized"
}
```

### Invalid Token
```typescript
// If token is invalid or expired:
// HTTP 401 Unauthorized
{
  "statusCode": 401,
  "message": "Unauthorized"
}
```

### Token Valid but User Not Found
```typescript
// If token is valid but user doesn't exist:
// @CurrentUser() will still extract the data from the token
// But subsequent database operations might fail
```

## Best Practices

### 1. Use Specific Properties
```typescript
// ✅ Good - only get what you need
@CurrentUser('id') userId: string

// ❌ Avoid - getting entire user object when you only need ID
@CurrentUser() user: any
```

### 2. Type Safety
```typescript
// ✅ Good - use proper types
@CurrentUser('id') userId: string
@CurrentUser('roles') roles: string[]

// ❌ Avoid - using any type
@CurrentUser() user: any
```

### 3. Consistent Parameter Order
```typescript
// ✅ Good - consistent order
async method(
  @Param('id') id: string,
  @Body() dto: SomeDto,
  @CurrentUser('id') userId: string,
) {}
```

## Common Use Cases

### 1. Resource Ownership
```typescript
@Get('orders/:id')
async getOrder(
  @Param('id') orderId: string,
  @CurrentUser('id') userId: string,
) {
  // Ensure user can only access their own orders
  const order = await this.orderService.findOne(orderId);
  
  if (order.userId !== userId) {
    throw new ForbiddenException('Access denied');
  }
  
  return order;
}
```

### 2. Audit Logging
```typescript
@Post('products')
async createProduct(
  @Body() dto: CreateProductDto,
  @CurrentUser('id') userId: string,
) {
  const product = await this.productService.create(dto);
  
  // Log who created the product
  await this.auditService.log({
    action: 'CREATE_PRODUCT',
    userId,
    resourceId: product.id,
  });
  
  return product;
}
```

### 3. User-Specific Data
```typescript
@Get('recommendations')
async getRecommendations(@CurrentUser('id') userId: string) {
  // Get personalized recommendations
  return await this.recommendationService.getForUser(userId);
}
```

## Summary

| Usage | Purpose | Example |
|-------|---------|---------|
| `@CurrentUser()` | Get entire user object | Profile operations |
| `@CurrentUser('id')` | Get user ID only | Most operations |
| `@CurrentUser('email')` | Get user email | Email operations |
| `@CurrentUser('roles')` | Get user roles | Authorization checks |

---

**Your updated code now correctly gets the logged-in user ID!** ✅
## Stripe Payments & Subscriptions

This document explains how to integrate **Stripe** into this NestJS project for handling **payments** and **subscriptions**, building on the existing authentication setup.

### 1. Prerequisites

- **Stripe account**: Create one and get your API keys from the Stripe Dashboard.
- **Node packages**:
  ```bash
  npm install stripe
  npm install --save-dev @types/stripe
  ```
- **Environment variables** (e.g. in `.env`):
  ```env
  STRIPE_SECRET_KEY=sk_test_...
  STRIPE_WEBHOOK_SECRET=whsec_...
  STRIPE_PRICE_ID_BASIC=price_...
  STRIPE_PRICE_ID_PRO=price_...
  ```

> Use **test keys** in development and **live keys** in production. Never commit real keys to version control.

### 2. Configuration

Extend your existing configuration to include Stripe settings, so you can inject them via `ConfigService`:

```ts
// configuration.ts (conceptual change)
export default () => ({
  // ...existing config
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
    priceIds: {
      basic: process.env.STRIPE_PRICE_ID_BASIC,
      pro: process.env.STRIPE_PRICE_ID_PRO,
    },
  },
});
```

### 3. Stripe Module & Service (High-Level)

Create a dedicated module (e.g. `StripeModule` or `BillingModule`) to encapsulate Stripe logic.

```ts
// stripe.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { StripeService } from './stripe.service';

@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: 'STRIPE_CLIENT',
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new Stripe(config.get<string>('stripe.secretKey')!, {
          apiVersion: '2024-06-20',
        }),
    },
    StripeService,
  ],
  exports: [StripeService],
})
export class StripeModule {}
```

```ts
// stripe.service.ts
import { Inject, Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import { ConfigService } from '@nestjs/config';
import { User } from '../users/entities/user.entity';

@Injectable()
export class StripeService {
  constructor(
    @Inject('STRIPE_CLIENT') private readonly stripe: Stripe,
    private readonly config: ConfigService,
  ) {}

  async createCheckoutSession(user: User, priceId: string) {
    return this.stripe.checkout.sessions.create({
      mode: 'subscription',
      customer_email: user.email,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url:
        'https://your-app.com/billing/success?session_id={CHECKOUT_SESSION_ID}',
      cancel_url: 'https://your-app.com/billing/cancel',
    });
  }

  async createBillingPortalSession(stripeCustomerId: string) {
    return this.stripe.billingPortal.sessions.create({
      customer: stripeCustomerId,
      return_url: 'https://your-app.com/settings/billing',
    });
  }
}
```

### 4. Linking Users to Stripe Customers

To manage subscriptions per user, store a `stripeCustomerId` on your `User` entity.

- **Add field** to `User`:
  - `stripeCustomerId?: string`
- When a user first subscribes:
  - If they don’t have a Stripe customer yet, create one:
    ```ts
    const customer = await this.stripe.customers.create({
      email: user.email,
      name: `${user.firstName} ${user.lastName}`,
    });
    // Save customer.id to user.stripeCustomerId
    ```
  - Reuse `stripeCustomerId` for future charges / billing portal sessions.

### 5. Creating a Subscription Checkout Flow

Typical flow using your existing JWT auth:

1. **User clicks “Upgrade”** in the frontend.
2. Frontend calls a protected API route, e.g. `POST /billing/checkout-session` (with `Authorization: Bearer` or cookies).
3. Controller uses `StripeService.createCheckoutSession` and returns `session.url`.
4. Frontend redirects the browser to `session.url` (Stripe Checkout).
5. On success, Stripe fires a **webhook** to your backend.
6. The webhook handler updates the user’s subscription status in your database.

Example controller endpoint:

```ts
// billing.controller.ts (sketch)
import { Controller, Post, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { StripeService } from './stripe.service';

@Controller('billing')
export class BillingController {
  constructor(
    private readonly stripeService: StripeService,
    private readonly config: ConfigService,
  ) {}

  @Post('checkout-session')
  @UseGuards(JwtAuthGuard)
  async createCheckoutSession(@CurrentUser() user: User) {
    const priceId = this.config.get<string>('stripe.priceIds.basic')!; // or pro
    const session = await this.stripeService.createCheckoutSession(user, priceId);
    return { url: session.url };
  }
}
```

### 6. Handling Stripe Webhooks

Stripe webhooks notify your app about important events (subscription created, renewed, canceled, etc.).

- Configure a webhook endpoint in Stripe Dashboard (e.g. `POST /webhooks/stripe`).
- Use `STRIPE_WEBHOOK_SECRET` to verify the signature.

```ts
// webhooks.controller.ts (sketch)
import {
  Controller,
  Headers,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import Stripe from 'stripe';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

@Controller('webhooks')
export class WebhooksController {
  private readonly stripe: Stripe;

  constructor(private readonly config: ConfigService) {
    this.stripe = new Stripe(this.config.get<string>('stripe.secretKey')!, {
      apiVersion: '2024-06-20',
    });
  }

  @Post('stripe')
  async handleStripeWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ) {
    const webhookSecret = this.config.get<string>('stripe.webhookSecret')!;

    let event: Stripe.Event;

    try {
      event = this.stripe.webhooks.constructEvent(
        (req as any).rawBody,
        signature,
        webhookSecret,
      );
    } catch (err) {
      // Invalid signature
      throw err;
    }

    switch (event.type) {
      case 'checkout.session.completed':
        // Mark user as subscribed (lookup by session.customer or client_reference_id)
        break;
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        // Update local subscription state
        break;
      default:
        break;
    }

    return { received: true };
  }
}
```

> **Important:** Stripe signature verification requires the **raw request body**. Configure NestJS (and your body parser) to expose `req.rawBody` for this route (see Nest docs for `rawBody` support).

### 7. Subscription State in Your App

Decide how to represent subscription state. Common fields (on `User` or a separate `Subscription` entity):

- `plan` (e.g. `'free'`, `'basic'`, `'pro'`)
- `isSubscribed: boolean`
- `stripeCustomerId: string`
- `stripeSubscriptionId: string`
- `currentPeriodEnd: Date`

On relevant Stripe events:

- **`checkout.session.completed`**:
  - Link `customer` / `subscription` ids to your user.
  - Set `isSubscribed = true` and `plan` based on the price used.
- **`customer.subscription.updated`**:
  - Update `plan`, `currentPeriodEnd`, and status (e.g. `active`, `past_due`).
- **`customer.subscription.deleted`**:
  - Set `isSubscribed = false` and clear subscription IDs as needed.

### 8. Restricting Features by Subscription

You can reuse your existing auth/roles infrastructure:

- Add a custom decorator/guard like `@RequiresSubscription('pro')` that:
  - Reads subscription data from `request.user` (or DB).
  - Throws if the user does not have the required plan.
- Apply it to controllers or routes that represent **paid features**.

### 9. Local Development Tips

- Use Stripe **test mode** and test card numbers (e.g. `4242 4242 4242 4242`).
- Use the Stripe CLI to forward webhooks to your local app:
  ```bash
  stripe listen --forward-to localhost:3000/webhooks/stripe
  ```
- Log incoming webhook payloads while building out your subscription update logic.

---

### 10. Full Code Implementation: Subscriptions & One‑Time Payments

This section brings everything together into a **concrete implementation** using:

- `StripeModule` / `StripeService` – all Stripe API calls
- `BillingModule` / `BillingService` / `BillingController` – persistence + HTTP API
- `Subscription` and `Payment` entities – for long‑term records

> The code below is meant as a **reference implementation**. You can copy/paste and adapt it to match your exact naming and routes.

#### 10.1 Data Model (Entities)

**`Subscription` entity** (already similar to what you have):

```ts
import { Column, Entity, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../database/entities/base.entity';
import { User } from '../../users/entities/user.entity';

export enum SubscriptionStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  PAST_DUE = 'past_due',
  CANCELED = 'canceled',
  TRIALING = 'trialing',
}

export enum SubscriptionPlan {
  FREE = 'free',
  BASIC = 'basic',
  PRO = 'pro',
}

@Entity('subscriptions')
export class Subscription extends BaseEntity {
  @ManyToOne(() => User, { nullable: false })
  user: User;

  @Column({
    type: 'enum',
    enum: SubscriptionPlan,
    default: SubscriptionPlan.FREE,
  })
  plan: SubscriptionPlan;

  @Column({
    type: 'enum',
    enum: SubscriptionStatus,
    default: SubscriptionStatus.INACTIVE,
  })
  status: SubscriptionStatus;

  @Column({ nullable: true })
  providerCustomerId: string | null;

  @Column({ nullable: true })
  providerSubscriptionId: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  currentPeriodStart: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  currentPeriodEnd: Date | null;
}
```

**`Payment` entity** (one‑time or subscription‑related charges):

```ts
import { Column, Entity, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../database/entities/base.entity';
import { User } from '../../users/entities/user.entity';

export enum PaymentStatus {
  PENDING = 'pending',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
  REFUNDED = 'refunded',
}

@Entity('payments')
export class Payment extends BaseEntity {
  @ManyToOne(() => User, { nullable: false })
  user: User;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  amount: string; // stored as string for precision

  @Column({ length: 3 })
  currency: string;

  @Column({
    type: 'enum',
    enum: PaymentStatus,
    default: PaymentStatus.PENDING,
  })
  status: PaymentStatus;

  @Column({ nullable: true })
  providerPaymentId: string | null; // Stripe payment_intent or charge id

  @Column({ nullable: true })
  providerChargeId: string | null;

  @Column({ nullable: true })
  description: string | null;
}
```

#### 10.2 StripeModule & StripeService (Subscriptions + One‑Time)

**`StripeModule`**:

```ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { StripeService } from './stripe.service';

@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: 'STRIPE_CLIENT',
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new Stripe(config.get<string>('stripe.secretKey')!, {
          apiVersion: '2024-06-20',
        }),
    },
    StripeService,
  ],
  exports: [StripeService],
})
export class StripeModule {}
```

**`StripeService`** – includes helpers for:

- subscription checkout
- one‑time payment checkout
- billing portal

```ts
import { Inject, Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import { ConfigService } from '@nestjs/config';
import { User } from '../users/entities/user.entity';

@Injectable()
export class StripeService {
  constructor(
    @Inject('STRIPE_CLIENT') private readonly stripe: Stripe,
    private readonly config: ConfigService,
  ) {}

  private getFrontendUrl() {
    return this.config.get<string>('frontendUrl') ?? 'http://localhost:3000';
  }

  async createSubscriptionCheckoutSession(user: User, priceId: string) {
    return this.stripe.checkout.sessions.create({
      mode: 'subscription',
      customer_email: user.email,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${this.getFrontendUrl()}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${this.getFrontendUrl()}/billing/cancel`,
      metadata: {
        userId: user.id.toString(),
        type: 'subscription',
      },
    });
  }

  async createOneTimeCheckoutSession(
    user: User,
    priceId: string,
    description?: string,
  ) {
    return this.stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: user.email,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${this.getFrontendUrl()}/billing/payment-success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${this.getFrontendUrl()}/billing/payment-cancel`,
      metadata: {
        userId: user.id.toString(),
        type: 'one_time',
        description: description ?? '',
      },
    });
  }

  async createBillingPortalSession(stripeCustomerId: string) {
    return this.stripe.billingPortal.sessions.create({
      customer: stripeCustomerId,
      return_url: `${this.getFrontendUrl()}/billing/portal`,
    });
  }
}
```

#### 10.3 BillingService: Persisting Subscriptions & Payments

```ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Subscription,
  SubscriptionPlan,
  SubscriptionStatus,
} from './entities/subscription.entity';
import { Payment, PaymentStatus } from './entities/payment.entity';
import { User } from '../users/entities/user.entity';

@Injectable()
export class BillingService {
  constructor(
    @InjectRepository(Subscription)
    private readonly subscriptionsRepo: Repository<Subscription>,
    @InjectRepository(Payment)
    private readonly paymentsRepo: Repository<Payment>,
  ) {}

  async markSubscriptionActive(params: {
    user: User;
    plan: SubscriptionPlan;
    providerCustomerId: string;
    providerSubscriptionId: string;
    currentPeriodStart?: Date;
    currentPeriodEnd?: Date;
  }): Promise<Subscription> {
    let subscription = await this.subscriptionsRepo.findOne({
      where: { user: { id: params.user.id } },
    });

    if (!subscription) {
      subscription = this.subscriptionsRepo.create({ user: params.user });
    }

    Object.assign(subscription, {
      plan: params.plan,
      status: SubscriptionStatus.ACTIVE,
      providerCustomerId: params.providerCustomerId,
      providerSubscriptionId: params.providerSubscriptionId,
      currentPeriodStart: params.currentPeriodStart ?? null,
      currentPeriodEnd: params.currentPeriodEnd ?? null,
    });

    return this.subscriptionsRepo.save(subscription);
  }

  async cancelSubscriptionForUser(user: User): Promise<void> {
    const subscription = await this.subscriptionsRepo.findOne({
      where: { user: { id: user.id } },
    });
    if (!subscription) return;

    subscription.status = SubscriptionStatus.CANCELED;
    await this.subscriptionsRepo.save(subscription);
  }

  async recordPayment(params: {
    user: User;
    amount: number;
    currency: string;
    status: PaymentStatus;
    providerPaymentId?: string;
    providerChargeId?: string;
    description?: string;
  }): Promise<Payment> {
    const payment = this.paymentsRepo.create({
      user: params.user,
      amount: params.amount.toString(),
      currency: params.currency,
      status: params.status,
      providerPaymentId: params.providerPaymentId ?? null,
      providerChargeId: params.providerChargeId ?? null,
      description: params.description ?? null,
    });
    return this.paymentsRepo.save(payment);
  }
}
```

#### 10.4 BillingController: HTTP API

Example controller exposing:

- `POST /billing/subscribe` – subscription checkout
- `POST /billing/pay` – one‑time checkout

```ts
import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { StripeService } from '../stripe/stripe.service';
import { BillingService } from './billing.service';
import { PaymentStatus } from './entities/payment.entity';

class OneTimePaymentDto {
  priceId: string;
  description?: string;
}

@Controller('billing')
export class BillingController {
  constructor(
    private readonly stripeService: StripeService,
    private readonly billingService: BillingService,
    private readonly config: ConfigService,
  ) {}

  @Post('subscribe')
  @UseGuards(JwtAuthGuard)
  async subscribe(@CurrentUser() user: User) {
    const priceId = this.config.get<string>('stripe.priceIds.basic')!; // or pro
    const session = await this.stripeService.createSubscriptionCheckoutSession(
      user,
      priceId,
    );

    // Optionally create a pending payment record now (will be updated via webhook)
    await this.billingService.recordPayment({
      user,
      amount: 0, // unknown until webhook; set if you know it
      currency: 'usd',
      status: PaymentStatus.PENDING,
      providerPaymentId: session.id,
      description: 'Subscription checkout created',
    });

    return { url: session.url };
  }

  @Post('pay')
  @UseGuards(JwtAuthGuard)
  async pay(
    @CurrentUser() user: User,
    @Body() body: OneTimePaymentDto,
  ) {
    const session = await this.stripeService.createOneTimeCheckoutSession(
      user,
      body.priceId,
      body.description,
    );

    await this.billingService.recordPayment({
      user,
      amount: 0,
      currency: 'usd',
      status: PaymentStatus.PENDING,
      providerPaymentId: session.id,
      description: body.description ?? 'One-time payment',
    });

    return { url: session.url };
  }
}
```

#### 10.5 Webhooks: Finalizing Subscription & Payment State

Webhook handler to update `Subscription` and `Payment` once Stripe confirms.

```ts
import {
  Controller,
  Headers,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import Stripe from 'stripe';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { BillingService } from '../billing/billing.service';
import { UsersService } from '../users/users.service';
import { PaymentStatus } from '../billing/entities/payment.entity';
import { SubscriptionPlan } from '../billing/entities/subscription.entity';

@Controller('webhooks')
export class WebhooksController {
  private readonly stripe: Stripe;

  constructor(
    private readonly config: ConfigService,
    private readonly billingService: BillingService,
    private readonly usersService: UsersService,
  ) {
    this.stripe = new Stripe(this.config.get<string>('stripe.secretKey')!, {
      apiVersion: '2024-06-20',
    });
  }

  @Post('stripe')
  async handleStripeWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ) {
    const webhookSecret = this.config.get<string>('stripe.webhookSecret')!;

    let event: Stripe.Event;

    try {
      event = this.stripe.webhooks.constructEvent(
        (req as any).rawBody,
        signature,
        webhookSecret,
      );
    } catch (err) {
      // Invalid signature
      throw err;
    }

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.metadata?.userId;
        if (!userId) break;

        const user = await this.usersService.findOne(userId);
        if (!user) break;

        if (session.mode === 'subscription') {
          const subscriptionId = session.subscription as string;
          const stripeSub =
            await this.stripe.subscriptions.retrieve(subscriptionId);

          await this.billingService.markSubscriptionActive({
            user,
            plan: SubscriptionPlan.BASIC, // or map from price
            providerCustomerId: stripeSub.customer as string,
            providerSubscriptionId: stripeSub.id,
            currentPeriodStart: new Date(
              (stripeSub.current_period_start ?? 0) * 1000,
            ),
            currentPeriodEnd: new Date(
              (stripeSub.current_period_end ?? 0) * 1000,
            ),
          });
        }

        await this.billingService.recordPayment({
          user,
          amount: (session.amount_total ?? 0) / 100,
          currency: session.currency ?? 'usd',
          status: PaymentStatus.SUCCEEDED,
          providerPaymentId: session.payment_intent as string,
          description: session.metadata?.description ?? undefined,
        });

        break;
      }

      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge;
        // Optionally update local payment record to REFUNDED
        break;
      }

      default:
        break;
    }

    return { received: true };
  }
}
```

With these pieces, you have a **complete end‑to‑end flow** for:

- **Subscriptions**: Stripe Checkout → webhook → `Subscription` + `Payment` tables.
- **One‑time payments**: Stripe Checkout → webhook → `Payment` table.

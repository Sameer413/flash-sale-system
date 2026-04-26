import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Razorpay from 'razorpay';

@Injectable()
export class RazorpayService {
  private readonly razorpay: Razorpay;

  constructor(private readonly config: ConfigService) {
    this.razorpay = new Razorpay({
      key_id: this.config.get<string>('razorpay.keyId') ?? '',
      key_secret: this.config.get<string>('razorpay.keySecret') ?? '',
    });
  }

  async createOrder(params: {
    amount: number;
    currency: string;
    receipt: string;
    notes?: Record<string, string>;
  }) {
    try {
      return await this.razorpay.orders.create({
        amount: params.amount,
        currency: params.currency,
        receipt: params.receipt,
        notes: params.notes,
      });
    } catch {
      throw new InternalServerErrorException('Failed to create Razorpay order');
    }
  }

  getPublicKey(): string {
    return this.config.get<string>('razorpay.keyId') ?? '';
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Order, OrderStatus } from './entities/order.entity';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { Product } from '../product/entities/product.entity';

@Injectable()
export class OrderService {
  constructor(
    @InjectRepository(Order)
    private readonly ordersRepo: Repository<Order>,
    @InjectRepository(Product)
    private readonly productRepo: Repository<Product>,
  ) {}

  async create(dto: CreateOrderDto): Promise<Order> {
    const product = await this.productRepo.findOne({ where: { id: dto.productId } });
    if (!product || !product.isActive) {
      throw new NotFoundException('Product not found');
    }

    const totalAmount = dto.unitPrice * dto.quantity;
    const order = this.ordersRepo.create({
      product,
      quantity: dto.quantity,
      unitPrice: dto.unitPrice.toString(),
      totalAmount: totalAmount.toString(),
      customerEmail: dto.customerEmail,
      status: OrderStatus.PENDING,
      transactionId: dto.transactionId ?? null,
    });

    return this.ordersRepo.save(order);
  }

  async findAll(limit = 50): Promise<Order[]> {
    return this.ordersRepo.find({
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async findOne(id: string): Promise<Order> {
    const order = await this.ordersRepo.findOne({ where: { id } });
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    return order;
  }

  async update(id: string, dto: UpdateOrderDto): Promise<Order> {
    const order = await this.findOne(id);

    if (dto.quantity !== undefined) {
      order.quantity = dto.quantity;
    }

    if (dto.unitPrice !== undefined) {
      order.unitPrice = dto.unitPrice.toString();
    }

    if (dto.customerEmail !== undefined) {
      order.customerEmail = dto.customerEmail;
    }

    if (dto.productId !== undefined) {
      const product = await this.productRepo.findOne({ where: { id: dto.productId } });
      if (!product || !product.isActive) {
        throw new NotFoundException('Product not found');
      }
      order.product = product;
    }

    if (dto.transactionId !== undefined) {
      order.transactionId = dto.transactionId;
    }

    if (dto.quantity !== undefined || dto.unitPrice !== undefined) {
      order.totalAmount = (Number(order.unitPrice) * order.quantity).toString();
    }

    return this.ordersRepo.save(order);
  }

  async remove(id: string): Promise<void> {
    const order = await this.findOne(id);
    await this.ordersRepo.remove(order);
  }
}


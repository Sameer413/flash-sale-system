import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Product } from './entities/product.entity';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { RedisService } from 'src/database/redis/redis.service';
import { InventoryService } from '../inventory/inventory.service';

@Injectable()
export class ProductService {
  constructor(
    @InjectRepository(Product)
    private readonly productRepo: Repository<Product>,
    private readonly redisService: RedisService,
    private readonly inventoryService: InventoryService,
    private readonly dataSource: DataSource,
  ) {}

  async create(dto: CreateProductDto): Promise<Product> {
    const product = this.productRepo.create({
      ...dto,
      description: dto.description ?? null,
      stock: dto.stock ?? 0,
      isActive: dto.isActive ?? true,
    });
    return this.productRepo.save(product);
  }

  async findAll(
    limit = 20,
    page: number = 1,
    search: string = '',
  ): Promise<Product[]> {
    const key = `products:${page}:${limit}:${search}`;

    const cached = await this.redisService.get(key);

    if (cached) {
      return JSON.parse(cached);
    }

    const query = this.productRepo.createQueryBuilder('product');
    query.where({ isActive: true });
    if (search) {
      query.andWhere('product.name LIKE :search', { search: `%${search}%` });
    }
    query.orderBy('product.createdAt', 'DESC');
    query.take(limit);
    query.skip((page - 1) * limit);

    const products = await query.getMany();
    await this.redisService.set(key, JSON.stringify(products), 60); // Cache for 60 seconds

    return products;
  }

  async findOne(id: string): Promise<Product> {
    const product = await this.productRepo.findOne({ where: { id } });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return product;
  }

  async getProductAvailability(
    id: string,
  ): Promise<{ availableStock: number; canBuy: boolean }> {
    const cacheKey = `product:${id}:availability`;
    const cached = await this.redisService.get(cacheKey);

    if (cached) {
      const data = JSON.parse(cached);
      return {
        availableStock: data.availableStock,
        canBuy: data.canBuy,
      };
    }

    // Get product to check if it's active
    const product = await this.productRepo.findOne({
      where: { id },
      select: ['id', 'isActive'],
    });

    if (!product || !product.isActive) {
      const result = { availableStock: 0, canBuy: false };
      await this.redisService.set(cacheKey, JSON.stringify(result), 30);
      return result;
    }

    // Get actual available stock from inventory (accounts for reserved stock)
    try {
      const inventory = await this.inventoryService.getByProductId(id);
      const result = {
        availableStock: inventory.availableStock, // totalStock - reservedStock
        canBuy: inventory.availableStock > 0,
      };

      await this.redisService.set(cacheKey, JSON.stringify(result), 30);
      return result;
    } catch (error) {
      // If inventory doesn't exist, fall back to product.stock
      const result = {
        availableStock: product.stock || 0,
        canBuy: (product.stock || 0) > 0,
      };

      await this.redisService.set(cacheKey, JSON.stringify(result), 30);
      return result;
    }
  }

  async update(id: string, dto: UpdateProductDto): Promise<Product> {
    const product = await this.findOne(id);
    if (dto.name !== undefined) product.name = dto.name;
    if (dto.description !== undefined)
      product.description = dto.description ?? null;
    if (dto.price !== undefined) product.price = dto.price;
    if (dto.stock !== undefined) product.stock = dto.stock;
    if (dto.isActive !== undefined) product.isActive = dto.isActive;
    return this.productRepo.save(product);
  }

  async remove(id: string): Promise<void> {
    const product = await this.findOne(id);
    await this.productRepo.remove(product);
  }

  // Reserves stock for a purchase. Returns true if successful, false if not enough stock.
  async buy(
    userId: string,
    id: string,
    quantity: number,
  ): Promise<{ success: boolean; availableStock: number }> {
    const reservationMinutes = 10;

    return this.dataSource
      .transaction(async (manager) => {
        const productRepo = manager.getRepository(Product);

        // 1. Validate Product
        const product = await productRepo.findOne({
          where: { id },
          select: ['id', 'isActive'],
        });

        if (!product || !product.isActive) {
          return { success: false, availableStock: 0 };
        }

        // 2. Attempt to reserve stock in inventory (Atomic operation)
        const inventory = await this.inventoryService.reserveStockTx(
          manager,
          id,
          quantity,
        );

        if (!inventory.success) {
          return {
            success: false,
            availableStock: inventory.availableStock,
          };
        }

        // 3. Create Pending Order (not implemented here, but would go here)

        return {
          success: true,
          availableStock: inventory.availableStock,
        };
      })
      .then(async (result) => {
        if (result.success) {
          await this.redisService.set(
            `reservation:${id}`,
            'Pending',
            reservationMinutes * 60,
          );

          await this.redisService.del(`product:${id}:availability`); // Invalidate availability cache
        }

        return result;
      });
  }
}

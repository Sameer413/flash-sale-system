import { IsEmail, IsNumber, IsOptional, IsPositive, IsString, IsUUID, Length } from 'class-validator';
export class CreateOrderDto {
  @IsUUID()
  productId: string;

  @IsNumber()
  @IsPositive()
  quantity: number;

  @IsEmail()
  customerEmail: string;

  @IsString()
  @IsOptional()
  @Length(1, 255)
  transactionId?: string;

  @IsNumber()
  @IsPositive()
  unitPrice: number;
}
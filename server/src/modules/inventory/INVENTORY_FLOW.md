# Inventory Flow Diagram

## Stock States

```
┌─────────────────────────────────────────────────────────────┐
│                     INVENTORY RECORD                         │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐     │
│  │ Total Stock  │  │   Reserved   │  │     Sold     │     │
│  │              │  │    Stock     │  │    Stock     │     │
│  │   1000       │  │     50       │  │     200      │     │
│  └──────────────┘  └──────────────┘  └──────────────┘     │
│                                                              │
│  Available Stock = Total Stock - Reserved Stock = 950       │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

## Order Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                        ORDER LIFECYCLE                           │
└─────────────────────────────────────────────────────────────────┘

1. ADD TO CART
   ┌──────────────┐
   │ User adds    │
   │ item to cart │
   └──────┬───────┘
          │
          ▼
   ┌──────────────────────┐
   │ reserveStock(5)      │
   │                      │
   │ totalStock: 1000     │
   │ reservedStock: 50→55 │  (+5)
   │ soldStock: 200       │
   └──────────────────────┘


2. REMOVE FROM CART
   ┌──────────────┐
   │ User removes │
   │ from cart    │
   └──────┬───────┘
          │
          ▼
   ┌──────────────────────────┐
   │ releaseReservation(5)    │
   │                          │
   │ totalStock: 1000         │
   │ reservedStock: 55→50     │  (-5)
   │ soldStock: 200           │
   └──────────────────────────┘


3. COMPLETE ORDER
   ┌──────────────┐
   │ Payment      │
   │ successful   │
   └──────┬───────┘
          │
          ▼
   ┌──────────────────────────┐
   │ confirmSale(5)           │
   │                          │
   │ totalStock: 1000→995     │  (-5)
   │ reservedStock: 55→50     │  (-5)
   │ soldStock: 200→205       │  (+5)
   └──────────────────────────┘


4. CANCEL ORDER
   ┌──────────────┐
   │ Order        │
   │ cancelled    │
   └──────┬───────┘
          │
          ▼
   ┌──────────────────────────┐
   │ releaseReservation(5)    │
   │                          │
   │ totalStock: 1000         │
   │ reservedStock: 55→50     │  (-5)
   │ soldStock: 200           │
   └──────────────────────────┘


5. RESTOCK
   ┌──────────────┐
   │ New stock    │
   │ arrives      │
   └──────┬───────┘
          │
          ▼
   ┌──────────────────────────┐
   │ restock(100)             │
   │                          │
   │ totalStock: 1000→1100    │  (+100)
   │ reservedStock: 50        │
   │ soldStock: 200           │
   └──────────────────────────┘
```

## Stock Validation Rules

```
┌─────────────────────────────────────────────────────────────┐
│                    VALIDATION RULES                          │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ✓ totalStock >= 0                                          │
│  ✓ reservedStock >= 0                                       │
│  ✓ soldStock >= 0                                           │
│  ✓ reservedStock <= totalStock                              │
│                                                              │
│  ✓ availableStock = totalStock - reservedStock              │
│  ✓ canReserve(qty) = availableStock >= qty                  │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

## Service Method Flow

```
┌─────────────────────────────────────────────────────────────┐
│                   INVENTORY SERVICE                          │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  checkAvailability(productId, qty)                          │
│    └─> Returns: boolean                                     │
│                                                              │
│  reserveStock(productId, qty)                               │
│    ├─> Check: availableStock >= qty                         │
│    ├─> Update: reservedStock += qty                         │
│    └─> Returns: Inventory                                   │
│                                                              │
│  releaseReservation(productId, qty)                         │
│    ├─> Update: reservedStock -= qty                         │
│    └─> Returns: Inventory                                   │
│                                                              │
│  confirmSale(productId, qty)                                │
│    ├─> Check: reservedStock >= qty                          │
│    ├─> Update: reservedStock -= qty                         │
│    ├─> Update: soldStock += qty                             │
│    ├─> Update: totalStock -= qty                            │
│    └─> Returns: Inventory                                   │
│                                                              │
│  restock(productId, qty)                                    │
│    ├─> Update: totalStock += qty                            │
│    └─> Returns: Inventory                                   │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

## Database Schema

```sql
CREATE TABLE inventory (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id UUID NOT NULL UNIQUE,
  total_stock INTEGER NOT NULL DEFAULT 0,
  reserved_stock INTEGER NOT NULL DEFAULT 0,
  sold_stock INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  CONSTRAINT fk_product 
    FOREIGN KEY (product_id) 
    REFERENCES products(id) 
    ON DELETE CASCADE,
  
  CONSTRAINT check_total_stock 
    CHECK (total_stock >= 0),
  
  CONSTRAINT check_reserved_stock 
    CHECK (reserved_stock >= 0),
  
  CONSTRAINT check_sold_stock 
    CHECK (sold_stock >= 0),
  
  CONSTRAINT check_reserved_not_exceed_total 
    CHECK (reserved_stock <= total_stock)
);

CREATE INDEX idx_inventory_product_id ON inventory(product_id);
```

## API Endpoints Summary

```
PUBLIC ENDPOINTS
├─ GET    /inventory/product/:productId
│         Get inventory details
│
└─ GET    /inventory/product/:productId/availability?quantity=N
          Check if quantity is available

ADMIN ENDPOINTS
├─ GET    /inventory/low-stock?threshold=N
│         Get products with low stock
│
├─ GET    /inventory/statistics
│         Get inventory statistics
│
├─ POST   /inventory/product/:productId/reserve
│         Reserve stock
│
├─ POST   /inventory/product/:productId/release
│         Release reservation
│
├─ POST   /inventory/product/:productId/confirm-sale
│         Confirm sale
│
└─ POST   /inventory/product/:productId/restock
          Add new stock
```

## Error Scenarios

```
┌─────────────────────────────────────────────────────────────┐
│                    ERROR HANDLING                            │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  Scenario: Reserve more than available                      │
│  ├─ Request: reserveStock(productId, 1000)                  │
│  ├─ Available: 950                                          │
│  └─ Response: 400 BadRequestException                       │
│               "Insufficient stock. Available: 950,          │
│                Requested: 1000"                             │
│                                                              │
│  Scenario: Confirm sale without reservation                 │
│  ├─ Request: confirmSale(productId, 100)                    │
│  ├─ Reserved: 50                                            │
│  └─ Response: 400 BadRequestException                       │
│               "Cannot confirm sale. Reserved: 50,           │
│                Requested: 100"                              │
│                                                              │
│  Scenario: Product not found                                │
│  ├─ Request: getByProductId(invalidId)                      │
│  └─ Response: 404 NotFoundException                         │
│               "Inventory not found for product {id}"        │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

# Sakamoto POS Management System — Level 0 DFD

```mermaid
flowchart LR
  subgraph STAFF["System Users"]
    direction TB
    Owner[OWNER]
    Manager[MANAGER]
    Cashier[CASHIER]
  end

  POS((0<br/>SAKAMOTO POS<br/>MANAGEMENT SYSTEM))

  subgraph EXTERNAL["External Parties"]
    direction TB
    Customer[CUSTOMER]
    Supplier[SUPPLIER]
  end

  Owner -->|Login, product and employee updates, store settings, report filters| POS
  POS -->|System status, product and employee records, sales and inventory reports| Owner

  Manager -->|Login, branch operations, inventory updates, report filters| POS
  POS -->|Branch status, inventory and sales records, branch reports| Manager

  Cashier -->|Login, sales, holds, refunds, voids, customer lookup| POS
  POS -->|Product and stock details, approval status, receipts, shift summary| Cashier

  Customer -->|Registration and login, loyalty and reward requests| POS
  POS -->|Account status, points, QR code, purchase history, reward status| Customer

  Supplier -->|Product and supply details| POS
  POS -->|Purchase orders| Supplier

  classDef entity fill:#fff,stroke:#333,stroke-width:1.5px,color:#111
  classDef process fill:#e8f0fe,stroke:#4a6fa5,stroke-width:2px,color:#111
  class Owner,Manager,Cashier,Customer,Supplier entity
  class POS process
```

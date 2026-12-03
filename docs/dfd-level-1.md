# Level 1 Data Flow Diagram

## POS Management System

```mermaid
%%{init: {"flowchart": {"curve": "stepAfter", "nodeSpacing": 60, "rankSpacing": 100}}}%%
flowchart LR
  subgraph USERS["External Entities"]
    direction TB
    Owner[Owner]
    Manager[Manager]
    Cashier[Cashier]
    Customer[Customer]
    Supplier[Supplier]
  end

  subgraph PROCESSES["System Processes"]
    direction TB
    P1("1.0<br/>Authenticate User")
    P2("2.0<br/>Manage Products")
    P3("3.0<br/>Process Sales")
    P4("4.0<br/>Manage Inventory")
    P5("5.0<br/>Manage Employees")
    P6("6.0<br/>Manage Loyalty")
    P7("7.0<br/>Generate Reports")
  end

  subgraph STORES["Data Stores"]
    direction TB
    D1[(D1 User Accounts)]
    D2[(D2 Product Catalog)]
    D3[(D3 Transaction Records)]
    D4[(D4 Branch Inventory)]
    D5[(D5 Employee Records)]
    D6[(D6 Loyalty Accounts)]
    D7[(D7 Branches)]
    D8[(D8 Discount Rules)]
    D9[(D9 Suppliers)]
    D10[(D10 Purchase Orders)]
  end

  Owner -->|Login| P1
  Manager -->|Login| P1
  Cashier -->|Login| P1
  Customer -->|Login and registration| P1
  P1 -->|Login or account status| Owner
  P1 -->|Login status| Manager
  P1 -->|Login status| Cashier
  P1 -->|Account status| Customer
  P1 -->|User account data| D1
  D1 -->|Stored account data| P1
  P5 -->|Employee account creation| P1

  Owner -->|Product, discount and reward setup| P2
  Manager -->|Product updates| P2
  P2 -->|Product catalog| Owner
  P2 -->|Branch product catalog| Manager
  P2 -->|Product catalog and pricing| P3
  P2 -->|Product records| D2
  D2 -->|Product records| P2
  P2 -->|Product branch assignments| D7
  D7 -->|Branch list| P2
  P2 -->|Discount rules| D8
  D8 -->|Discount rules| P2
  D9 -->|Supplier list| P2

  Cashier -->|Sales, holds, refunds, voids and shift data| P3
  Owner -->|Authorization PIN| P3
  Manager -->|Authorization PIN| P3
  P3 -->|Receipt, approval status and shift summary| Cashier
  P3 -->|Sale and transaction updates| D3
  D3 -->|Transaction history| P3
  P3 -->|Stock deduction| D4
  D4 -->|Current stock| P3
  P3 -->|Discount lookup| D8
  D8 -->|Applicable discounts| P3
  P3 -->|Points earned| P6

  Manager -->|Purchase orders, transfers, adjustments and counts| P4
  Supplier -->|Supply information| P4
  P4 -->|Inventory status| Manager
  P4 -->|Purchase orders| Supplier
  P4 -->|Stock movements| D4
  D4 -->|Stock levels| P4
  P4 -->|Stock updates| D2
  P4 -->|Transfer branch request| D7
  D7 -->|Branch information| P4
  P4 -->|Supplier details request| D9
  D9 -->|Supplier details| P4
  P4 -->|Purchase order records| D10
  D10 -->|Purchase order records| P4

  Owner -->|Employee information| P5
  Manager -->|Cashier management data| P5
  P5 -->|Employee records| Owner
  P5 -->|Employee data| D5
  D5 -->|Employee records| P5
  P5 -->|Branch assignments| D7
  D7 -->|Current assignments| P5

  Cashier -->|Customer lookup| P6
  Customer -->|Reward redemption request| P6
  P6 -->|Points, QR code, history and redemption status| Customer
  P6 -->|Customer information| Cashier
  P6 -->|Redemption details| D3
  P6 -->|Point movements| D6
  D6 -->|Balance and ledger| P6

  Owner -->|Report filters| P7
  Manager -->|Branch report filters| P7
  P7 -->|Dashboard and business reports| Owner
  P7 -->|Branch reports| Manager
  D2 -->|Product data| P7
  D3 -->|Transaction data| P7
  D4 -->|Inventory data| P7
  D5 -->|Employee sales data| P7
  D6 -->|Loyalty data| P7
  D7 -->|Branch data| P7
  D8 -->|Discount data| P7
  D9 -->|Supplier data| P7
  D10 -->|Purchase order data| P7

  classDef entity fill:#fff,stroke:#333,stroke-width:1.5px,color:#111
  classDef process fill:#e8f0fe,stroke:#4a6fa5,stroke-width:2px,color:#111
  class Owner,Manager,Cashier,Customer,Supplier entity
  class P1,P2,P3,P4,P5,P6,P7 process
```

---

## External Entities

| Entity | Description |
|---|---|
| Owner | Store owner with full system access |
| Manager | Branch manager with branch-scoped access |
| Cashier | POS operator processing sales |
| Customer | End customer purchasing products and earning loyalty points |
| Supplier | External vendor supplying products |

---

## Processes

| ID | Name | Description |
|---|---|---|
| 1.0 | Authenticate User | Handles login, registration, and session management |
| 2.0 | Manage Products | Handles product catalog, discounts, categories, and redeemable items |
| 3.0 | Process Sales | Handles POS checkout, holds, refunds, voids, shift summaries, and authorizations |
| 4.0 | Manage Inventory | Handles purchase orders, transfers, stock adjustments, inventory counts, and suppliers |
| 5.0 | Manage Employees | Handles employee creation, updates, branch assignments, and role management |
| 6.0 | Manage Loyalty | Handles loyalty points, QR codes, customer lookup, and reward redemption |
| 7.0 | Generate Reports | Handles sales reports, inventory reports, dashboards, and branch reports |

---

## Data Stores

| ID | Name | Description |
|---|---|---|
| D1 | User Accounts | Stores login credentials, passwords, and account status |
| D2 | Product Catalog | Stores product names, barcodes, prices, costs, and categories |
| D3 | Transaction Records | Stores sale headers, line items, receipts, holds, refunds, and voids |
| D4 | Branch Inventory | Stores branch-specific stock levels and unit costs |
| D5 | Employee Records | Stores employee profiles, roles, phone, email, and status |
| D6 | Loyalty Accounts | Stores points balance, ledger entries, QR codes, and customer codes |
| D7 | Branches | Stores branch names, addresses, and configuration |
| D8 | Discount Rules | Stores discount types, percentages, and eligibility rules |
| D9 | Suppliers | Stores supplier names, contacts, and product catalogs |
| D10 | Purchase Orders | Stores PO details, quantities, received quantities, and status |

---

## Data Flows

### 1.0 Authenticate User

| Flow ID | From | To | Data Flow | Description |
|---|---|---|---|---|
| F1 | Owner | 1.0 | Login Credentials | Username/email and password for authentication |
| F2 | Manager | 1.0 | Login Credentials | Username/email and password for authentication |
| F3 | Cashier | 1.0 | Login Credentials | Username/email and password for authentication |
| F4 | Customer | 1.0 | Login Credentials | Username/email and password for authentication |
| F5 | Customer | 1.0 | Registration Information | Name, email, phone, and OTP for new account creation |
| F6 | 1.0 | Owner | Login Status | Authentication success/failure response with role and branch context |
| F7 | 1.0 | Manager | Login Status | Authentication success/failure response with role and branch context |
| F8 | 1.0 | Cashier | Login Status | Authentication success/failure with active branch requirement |
| F9 | 1.0 | Customer | Account Status | Authentication success/failure or registration confirmation |
| F10 | 1.0 | D1 | User Credentials | New or updated login credentials for storage |
| F11 | D1 | 1.0 | Stored Credentials | Retrieved password hash and account status for verification |
| F12 | 5.0 | 1.0 | Account Creation | Employee ID and credentials generated during employee creation |

---

### 2.0 Manage Products

| Flow ID | From | To | Data Flow | Description |
|---|---|---|---|---|
| F13 | Owner | 2.0 | Product Details | Product name, barcode, price, cost, category, and stock tracking settings |
| F14 | Owner | 2.0 | Discount Rules | Discount percentage, type, branch scope, and eligibility conditions |
| F15 | Owner | 2.0 | Redeemable Items | Reward item name, required points, image, and availability status |
| F16 | Manager | 2.0 | Product Data | Product creation or updates within assigned branch scope |
| F17 | 2.0 | Owner | Product Catalog | Complete product list with prices, stock, and branch availability |
| F18 | 2.0 | Manager | Product Catalog | Branch-scoped product list for assigned branches |
| F19 | 2.0 | 3.0 | Product Catalog | Product list with prices, availability, and discount eligibility for checkout |
| F20 | 2.0 | D2 | Product Information | New or updated product records for persistent storage |
| F21 | D2 | 2.0 | Product Information | Retrieved product records for display or editing |
| F22 | 2.0 | D7 | Branch Registration | Product-to-branch registration mapping |
| F23 | D7 | 2.0 | Branch List | List of available branches for product assignment |
| F24 | 2.0 | D8 | Discount Details | New or updated discount rules for storage |
| F25 | D8 | 2.0 | Discount Details | Retrieved discount rules for editing or display |
| F26 | D9 | 2.0 | Supplier List | List of registered suppliers for product supplier assignment |

---

### 3.0 Process Sales

| Flow ID | From | To | Data Flow | Description |
|---|---|---|---|---|
| F27 | Cashier | 3.0 | Sale Transactions | Cart items, payments, applied discounts, and attached customer |
| F28 | Cashier | 3.0 | Hold Requests | Cart items saved as On Hold for later resumption |
| F29 | Cashier | 3.0 | Refund Requests | Receipt reference and items to refund |
| F30 | Cashier | 3.0 | Shift Summary Data | Shift opening and closing counts and totals |
| F31 | Cashier | 3.0 | Lock Screen Request | Screen lock trigger with password for unlock |
| F32 | Cashier | 3.0 | Authorization Requests | Request for manager/owner PIN to approve restricted actions |
| F33 | Owner | 3.0 | Authorization PIN | Owner PIN for approving voids, refunds, or restricted discounts |
| F34 | Manager | 3.0 | Authorization PIN | Manager PIN for approving voids, refunds, or restricted discounts |
| F35 | 2.0 | 3.0 | Product Catalog | Product details and pricing for checkout |
| F36 | 3.0 | Cashier | Transaction Receipt | Printed or digital receipt with items, totals, and payment |
| F37 | 3.0 | Cashier | Authorization Status | Approval or denial of authorization request |
| F38 | 3.0 | 6.0 | Points Earned | Points earned from completed sale for loyalty credit |
| F39 | 3.0 | D3 | Sale Details | Transaction header, line items, payment, and status |
| F40 | D3 | 3.0 | Transaction History | Retrieved transaction for hold resumption, refund, or void |
| F41 | 3.0 | D4 | Stock Deduction | Quantity deducted from branch inventory for sold items |
| F42 | D4 | 3.0 | Current Stock | Current stock levels for availability validation during checkout |
| F43 | 3.0 | D8 | Applicable Discounts | Discount rules for the sale branch and items |
| F44 | D8 | 3.0 | Discount Rules | Discount percentage, type, and eligibility for price calculation |

---

### 4.0 Manage Inventory

| Flow ID | From | To | Data Flow | Description |
|---|---|---|---|---|
| F45 | Manager | 4.0 | Purchase Orders | PO items, quantities, costs, supplier, and branch destination |
| F46 | Manager | 4.0 | Transfer Requests | Source branch, destination branch, and items to transfer |
| F47 | Manager | 4.0 | Stock Adjustments | Items, quantities, reason, and branch for manual stock correction |
| F48 | Manager | 4.0 | Inventory Counts | Counted quantities per item for cycle or full inventory count |
| F49 | Supplier | 4.0 | Supply Information | Product catalog, prices, and availability from supplier |
| F50 | 4.0 | Supplier | Purchase Order | Approved PO sent to supplier via email or print |
| F51 | 4.0 | Manager | Inventory Status | Current stock levels, valuations, and movement history |
| F52 | 4.0 | D4 | Stock Movements | Quantity changes, reason, and reference for inventory history |
| F53 | D4 | 4.0 | Stock Levels | Current branch stock levels for validation |
| F54 | 4.0 | D2 | Stock Update | Aggregate stock synchronization across branches |
| F55 | 4.0 | D7 | Transfer Branches | Source and destination branch selection for transfers |
| F56 | D7 | 4.0 | Branch Information | Branch names and availability for transfer routing |
| F57 | 4.0 | D9 | Supplier Details | Supplier contact and product catalog requests |
| F58 | D9 | 4.0 | Supplier Details | Retrieved supplier information for PO creation |
| F59 | 4.0 | D10 | Purchase Order Records | New PO header and line items for tracking |
| F60 | D10 | 4.0 | Purchase Order Records | Retrieved PO details for receiving, editing, or status check |

---

### 5.0 Manage Employees

| Flow ID | From | To | Data Flow | Description |
|---|---|---|---|---|
| F61 | Owner | 5.0 | Employee Information | Name, email, phone, role, branch assignments, and PIN |
| F62 | Manager | 5.0 | Cashier Management Data | Cashier creation or updates within authorized branches |
| F63 | 5.0 | Owner | Employee Records | List of all employees with roles, branches, and status |
| F64 | 5.0 | 1.0 | Account Creation | Generated credentials and activation token for new employee |
| F65 | 5.0 | D5 | Employee Data | New or updated employee profile for storage |
| F66 | D5 | 5.0 | Employee Data | Retrieved employee records for editing or display |
| F67 | 5.0 | D7 | Branch Assignments | Employee-to-branch access mapping |
| F68 | D7 | 5.0 | Branch Assignments | Current branch assignments for validation |

---

### 6.0 Manage Loyalty

| Flow ID | From | To | Data Flow | Description |
|---|---|---|---|---|
| F69 | Customer | 6.0 | Redemption Requests | Selected redeemable item and quantity for point exchange |
| F70 | Cashier | 6.0 | Customer Lookup | Customer QR code or customer code for loyalty lookup |
| F71 | 3.0 | 6.0 | Points Earned | Points earned from completed sale transaction |
| F72 | 6.0 | Customer | Loyalty Points Balance | Current available points after expiration and redemptions |
| F73 | 6.0 | Customer | QR Code | Customer QR code for cashier scanning during checkout |
| F74 | 6.0 | Customer | Redemption Status | Success or failure of reward redemption request |
| F75 | 6.0 | Customer | Purchase History | List of past purchases with points earned |
| F76 | 6.0 | Cashier | Customer Information | Customer name, points balance, and QR code for POS display |
| F77 | 6.0 | D3 | Redemption Details | Redeemed item and point deduction recorded in transaction |
| F78 | 6.0 | D6 | Point Movements | Earned, redeemed, expired, or adjusted point ledger entries |
| F79 | D6 | 6.0 | Balance Information | Current point balance and ledger history |

---

### 7.0 Generate Reports

| Flow ID | From | To | Data Flow | Description |
|---|---|---|---|---|
| F80 | Owner | 7.0 | Report Filters | Date range, store, employee, category, and search filters |
| F81 | Manager | 7.0 | Report Filters | Date range, employee, and search filters within branch scope |
| F82 | 7.0 | Owner | Dashboard Summary | Key metrics: total sales, transactions, items sold, and points awarded |
| F83 | 7.0 | Owner | Sales Reports | Sales summary, sales by item, sales by category, sales by employee |
| F84 | 7.0 | Owner | Inventory Reports | Inventory valuation, stock levels, and movement history |
| F85 | 7.0 | Manager | Branch Reports | Branch-scoped sales, receipts, discounts, voids, and refunds |
| F86 | D2 | 7.0 | Product Data | Product names, categories, and prices for report calculations |
| F87 | D3 | 7.0 | Transaction Data | Completed, paid, refunded, and voided transactions for metrics |
| F88 | D4 | 7.0 | Inventory Data | Stock levels, costs, and movements for valuation reports |
| F89 | D5 | 7.0 | Employee Sales Data | Employee names and associated sales for employee reports |
| F90 | D6 | 7.0 | Loyalty Data | Points earned, redeemed, expired for loyalty reports |
| F91 | D7 | 7.0 | Branch Data | Branch names and groupings for multi-branch reports |
| F92 | D8 | 7.0 | Discount Data | Discount amounts and types for discount reports |
| F93 | D9 | 7.0 | Supplier Data | Supplier names and associated purchases for supplier reports |
| F94 | D10 | 7.0 | Purchase Order Data | PO counts, amounts, and status for purchasing reports |

---

## Flow Summary

| Process | External Entity Flows | Process-to-Process Flows | Data Store Flows | Total |
|---|---|---|---|---|
| 1.0 Authenticate User | 9 | 1 | 2 | 12 |
| 2.0 Manage Products | 5 | 1 | 8 | 14 |
| 3.0 Process Sales | 10 | 2 | 6 | 18 |
| 4.0 Manage Inventory | 7 | 0 | 8 | 15 |
| 5.0 Manage Employees | 3 | 1 | 4 | 8 |
| 6.0 Manage Loyalty | 6 | 1 | 2 | 9 |
| 7.0 Generate Reports | 4 | 0 | 10 | 14 |
| **Total** | **44** | **6** | **40** | **90** |

---

## DFD Validation Checklist

| Rule | Status |
|---|---|
| All processes numbered (1.0–7.0) | ✓ |
| All data stores labeled (D1–D10) | ✓ |
| Every process has at least one input and one output | ✓ |
| No data flows directly between external entities | ✓ |
| No data flows directly between data stores | ✓ |
| No Process 0 or System box | ✓ |
| All data flows labeled with nouns | ✓ |
| Process-to-process flows exist only where meaningful | ✓ |
| External entities connect directly to Level 1 processes | ✓ |

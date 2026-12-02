# Use Case Diagram — Sakamoto POS System

## Mermaid Diagram

```mermaid
graph TB
    subgraph "POS System"
        UC1(Login / Logout)
        UC2(Process Sale)
        UC3(Hold / Resume Order)
        UC4(Void Transaction)
        UC5(Process Refund)
        UC6(View & Reprint Receipt)
        UC7(Loyalty Lookup)
        UC8(Shift Summary)
        UC9(Request Manager Approval)
        UC10(Manage Products)
        UC11(Manage Inventory)
        UC12(Manage Purchase Orders)
        UC13(Stock Adjustments)
        UC14(Inventory Transfer)
        UC15(Inventory Counting)
        UC16(Manage Employees)
        UC17(Manage Customers & Points)
        UC18(Manage Rewards / Redeem Items)
        UC19(View Reports & Analytics)
        UC20(Manage Branches)
        UC21(Manage Store Settings)
        UC22(Manage Tax & Loyalty Config)
        UC23(Customer Dashboard)
        UC24(View Loyalty Points & QR Code)
        UC25(Redeem Rewards)
    end

    Owner --- UC1 & UC2 & UC3 & UC4 & UC5 & UC6 & UC7 & UC8 & UC9
    Owner --- UC10 & UC11 & UC12 & UC13 & UC14 & UC15
    Owner --- UC16 & UC17 & UC18 & UC19 & UC20 & UC21 & UC22

    Manager --- UC1 & UC10 & UC11 & UC12 & UC13 & UC14 & UC15
    Manager --- UC16 & UC17 & UC19 & UC9

    Cashier --- UC1 & UC2 & UC3 & UC4 & UC5 & UC6 & UC7 & UC8
    Cashier --- UC9

    Customer --- UC23 & UC24 & UC25
```

## Actor Summary

| Actor | Key Use Cases |
|---|---|
| **Owner** | Full access — products, inventory, employees, branches, settings, reports, rewards |
| **Manager** | Branch-scoped — products, inventory, cashier management, reports, approvals |
| **Cashier** | POS — process sale, hold/resume, void, refund, receipts, loyalty, shift summary, approvals |
| **Customer** | Dashboard, view points & QR code, redeem rewards |

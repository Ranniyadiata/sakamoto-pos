# Activity Diagram

Last source scan: 2026-06-26

This activity diagram summarizes the main Sakamoto POS system workflow across authentication, role-based navigation, cashier checkout, inventory updates, loyalty, receipt workflows, and management reports.

```mermaid
flowchart TD
    Start([Start]) --> Login[User opens system and logs in]
    Login --> Auth{Credentials valid?}
    Auth -- No --> LoginError[Show login error]
    LoginError --> Login
    Auth -- Yes --> ResolveRole[Resolve user role and branch access]

    ResolveRole --> Role{User role}

    Role -- Owner --> OwnerDashboard[Open owner dashboard]
    Role -- Manager --> ManagerDashboard[Open manager dashboard]
    Role -- Cashier --> CashierBranch{Active branch selected?}
    Role -- Customer --> CustomerDashboard[Open customer loyalty dashboard]

    CashierBranch -- No --> SelectBranch[Select assigned branch]
    SelectBranch --> CashierDashboard[Open cashier POS dashboard]
    CashierBranch -- Yes --> CashierDashboard

    OwnerDashboard --> OwnerAction{Select owner module}
    OwnerAction -- Manage branches/employees/products/settings --> AdminWork[Validate permissions and save administration changes]
    OwnerAction -- Manage inventory --> InventoryFlow
    OwnerAction -- View reports --> ReportFlow
    OwnerAction -- Configure loyalty/rewards/discounts --> ConfigWork[Save configuration and audit changes]

    ManagerDashboard --> ManagerAction{Select manager module}
    ManagerAction -- Manage products/inventory --> InventoryFlow
    ManagerAction -- View reports --> ReportFlow
    ManagerAction -- Approve restricted action --> ApprovalFlow
    ManagerAction -- Manage cashiers --> CashierAdmin[Validate branch scope and save cashier account changes]

    CustomerDashboard --> EnsureAccount[Ensure loyalty account and QR code exist]
    EnsureAccount --> CustomerAction{Customer action}
    CustomerAction -- View points/history --> DisplayLoyalty[Display balance, QR, and ledger history]
    CustomerAction -- Redeem reward --> RedeemCheck{Enough points and redemption enabled?}
    RedeemCheck -- No --> RedeemDenied[Show redemption error]
    RedeemCheck -- Yes --> RedeemReward[Deduct points and write loyalty ledger]
    RedeemDenied --> CustomerAction
    RedeemReward --> CustomerAction
    DisplayLoyalty --> CustomerAction

    CashierDashboard --> CashierAction{Cashier action}
    CashierAction -- Build sale --> BuildCart[Add products to cart]
    CashierAction -- Resume held order --> LoadHold[Load held transaction for current cashier and branch]
    CashierAction -- Receipt history --> ReceiptFlow
    CashierAction -- Shift summary/restricted action --> ApprovalFlow

    LoadHold --> BuildCart
    BuildCart --> AttachCustomer{Attach loyalty customer?}
    AttachCustomer -- Yes --> LookupCustomer[Scan or enter customer QR/code]
    LookupCustomer --> CustomerFound{Customer found?}
    CustomerFound -- No --> AttachCustomer
    CustomerFound -- Yes --> ApplyDiscount
    AttachCustomer -- No --> ApplyDiscount{Apply discount?}

    ApplyDiscount -- Restricted discount --> ApprovalFlow
    ApprovalFlow --> ApprovalResult{Approved?}
    ApprovalResult -- No --> ActionDenied[Show authorization error]
    ActionDenied --> CashierAction
    ApprovalResult -- Yes --> ContinueAction[Continue protected workflow]
    ContinueAction --> PaymentStep

    ApplyDiscount -- No discount or allowed discount --> PaymentStep[Enter payment details]
    PaymentStep --> CheckoutChoice{Complete sale or hold order?}
    CheckoutChoice -- Hold order --> SaveHold[Save cart as On Hold transaction]
    SaveHold --> CashierAction

    CheckoutChoice -- Complete sale --> ValidateSale{Sale valid and payment covers total?}
    ValidateSale -- No --> SaleError[Show checkout validation error]
    SaleError --> BuildCart
    ValidateSale -- Yes --> StockCheck{Tracked stock available?}
    StockCheck -- No --> StockError[Show insufficient stock error]
    StockError --> BuildCart
    StockCheck -- Yes --> SaveSale[Create transaction and line items]
    SaveSale --> DeductStock[Deduct tracked inventory and write history]
    DeductStock --> AwardPoints{Loyalty customer attached and earning enabled?}
    AwardPoints -- Yes --> WriteEarnedPoints[Award points and write loyalty ledger]
    AwardPoints -- No --> ReceiptPrint
    WriteEarnedPoints --> ReceiptPrint[Render and print receipt]
    ReceiptPrint --> CashierAction

    ReceiptFlow[Open receipt history] --> ReceiptSearch[Search or filter receipts]
    ReceiptSearch --> ReceiptAction{Receipt action}
    ReceiptAction -- Reprint --> LogReprint[Log reprint and render receipt]
    LogReprint --> ReceiptSearch
    ReceiptAction -- Refund --> RefundApproval[Request owner or manager authorization]
    RefundApproval --> RefundApproved{Approved and not expired?}
    RefundApproved -- No --> ReceiptSearch
    RefundApproved -- Yes --> RefundType{Full or partial refund?}
    RefundType --> ProcessRefund[Restore stock, update returned quantities, write refund audit]
    ProcessRefund --> ReversePoints[Reverse earned loyalty points when applicable]
    ReversePoints --> ReceiptSearch
    ReceiptAction -- Back --> CashierAction

    InventoryFlow[Open inventory module] --> InventoryAction{Inventory activity}
    InventoryAction -- Purchase receiving --> ReceiveStock[Increase branch stock and update costs]
    InventoryAction -- Transfer --> TransferStock[Deduct source stock and receive destination stock]
    InventoryAction -- Adjustment/count --> AdjustStock[Apply stock correction with reason]
    ReceiveStock --> InventoryHistory[Write inventory movement history]
    TransferStock --> InventoryHistory
    AdjustStock --> InventoryHistory
    InventoryHistory --> ManagementEnd[Return to owner/manager dashboard]

    ReportFlow[Open reports module] --> ReportFilters[Select date, branch, employee, or search filters]
    ReportFilters --> AccessFilter[Apply role and branch access filters]
    AccessFilter --> CalculateReport[Calculate sales, receipts, discounts, loyalty, refunds, voids, and inventory metrics]
    CalculateReport --> DisplayReport[Display summary cards, tables, and charts]
    DisplayReport --> ManagementEnd

    AdminWork --> ManagementEnd
    ConfigWork --> ManagementEnd
    CashierAdmin --> ManagementEnd
    ManagementEnd --> End([End])
```

## Main Activity Summary

1. The user logs in, and the system validates credentials.
2. The system resolves the user's role and branch access.
3. The user is routed to the owner, manager, cashier, or customer workflow.
4. Cashiers process sales, held orders, receipts, refunds, and loyalty lookups for one active branch.
5. Completed sales create transaction records, deduct tracked inventory, award loyalty points when applicable, and print receipts.
6. Owners and managers handle inventory, reporting, approval, and administration workflows according to branch permissions.
7. Customers view loyalty details and redeem configured rewards when they have enough points.

## Key Decision Points

- Invalid login returns the user to the login form.
- Cashiers must select an active branch before using POS features.
- Restricted discounts, refunds, voids, shift summaries, and other protected workflows require owner or manager approval.
- Held orders do not deduct inventory until they are resumed and completed as sales.
- Refunds restore inventory and reverse loyalty points when applicable.
- Owner and manager reports always apply role and branch access filters before displaying data.

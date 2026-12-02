# Simple System Flowchart — Sakamoto POS

```mermaid
flowchart TD
    Start([START]) --> Access[User accesses system]
    Access --> Login[Login]
    Login --> Credentials{Valid credentials?}
    Credentials -- No --> LoginError[Show login error]
    LoginError --> LoginAgain[Login again]
    LoginAgain --> Login
    Credentials -- Yes --> Role[Select role]

    subgraph Owner["Owner"]
        direction TB
        OwnerSelect{Select owner action}
        OwnerBranch[Manage branches / store]
        OwnerProducts[Manage products]
        OwnerInventory[Manage inventory]
        OwnerEmployees[Manage employees]
        OwnerReports[View reports]
        OwnerSettings[System settings]
    end

    subgraph Manager["Manager"]
        direction TB
        ManagerSelect{Select manager action}
        ManagerProducts[Manage products]
        ManagerInventory[Manage inventory]
        ManagerTransfers[Manage transfers]
        ManagerReports[View reports]
        ManagerEmployees[Manage employees]
    end

    subgraph Cashier["Cashier"]
        direction TB
        CashierSelect{Select cashier action}
        CashierSales[Process sales (POS)]
        CashierPayments[Process payments]
        CashierReceipts[Issue receipts]
        CashierReturns[Handle returns / voids]
        CashierLoyalty[Loyalty transactions]
    end

    subgraph Customer["Customer"]
        direction TB
        CustomerSelect{Select customer action}
        CustomerBrowse[Browse products]
        CustomerPurchase[Complete purchase]
        CustomerRewards[Redeem rewards]
        CustomerPoints[Earn loyalty points]
    end

    Role -- Owner --> OwnerSelect
    Role -- Manager --> ManagerSelect
    Role -- Cashier --> CashierSelect
    Role -- Customer --> CustomerSelect

    OwnerSelect --> OwnerBranch
    OwnerSelect --> OwnerProducts
    OwnerSelect --> OwnerInventory
    OwnerSelect --> OwnerEmployees
    OwnerSelect --> OwnerReports
    OwnerSelect --> OwnerSettings
    ManagerSelect --> ManagerProducts
    ManagerSelect --> ManagerInventory
    ManagerSelect --> ManagerTransfers
    ManagerSelect --> ManagerReports
    ManagerSelect --> ManagerEmployees
    CashierSelect --> CashierSales
    CashierSelect --> CashierPayments
    CashierSelect --> CashierReceipts
    CashierSelect --> CashierReturns
    CashierSelect --> CashierLoyalty
    CustomerSelect --> CustomerBrowse
    CustomerSelect --> CustomerPurchase
    CustomerSelect --> CustomerRewards
    CustomerSelect --> CustomerPoints

    OwnerBranch --> Perform[Perform selected actions]
    OwnerProducts --> Perform
    OwnerInventory --> Perform
    OwnerEmployees --> Perform
    OwnerReports --> Perform
    OwnerSettings --> Perform
    ManagerProducts --> Perform
    ManagerInventory --> Perform
    ManagerTransfers --> Perform
    ManagerReports --> Perform
    ManagerEmployees --> Perform
    CashierSales --> Perform
    CashierPayments --> Perform
    CashierReceipts --> Perform
    CashierReturns --> Perform
    CashierLoyalty --> Perform
    CustomerBrowse --> Perform
    CustomerPurchase --> Perform
    CustomerRewards --> Perform
    CustomerPoints --> Perform

    Perform --> Confirm{Save / confirm changes?}
    Confirm -- No --> Cancel[Cancel action]
    Cancel --> Perform
    Confirm -- Yes --> Update[Update system]
    Update --> Results[Show results]
    Results --> Continue{Continue using system?}
    Continue -- Yes --> Role
    Continue -- No --> Logout[Logout]
    Logout --> End([END])

    style Start fill:#e2eee2,stroke:#8da58d
    style End fill:#e2eee2,stroke:#8da58d
    style Role fill:#dce8f8,stroke:#91a9c8
    style Perform fill:#dce8f8,stroke:#91a9c8
    style Confirm fill:#fbe2c8,stroke:#d6a56f
    style Continue fill:#fbe2c8,stroke:#d6a56f
    style Login fill:#dce8f8,stroke:#91a9c8
    style LoginError fill:#dce8f8,stroke:#91a9c8
    style LoginAgain fill:#dce8f8,stroke:#91a9c8
    style Update fill:#dce8f8,stroke:#91a9c8
    style Results fill:#dce8f8,stroke:#91a9c8
    style Cancel fill:#dce8f8,stroke:#91a9c8
    style Logout fill:#dce8f8,stroke:#91a9c8
    style OwnerBranch fill:#d9ead3,stroke:#93b886
    style OwnerSelect fill:#d9ead3,stroke:#93b886
    style OwnerProducts fill:#d9ead3,stroke:#93b886
    style OwnerInventory fill:#d9ead3,stroke:#93b886
    style OwnerEmployees fill:#d9ead3,stroke:#93b886
    style OwnerReports fill:#d9ead3,stroke:#93b886
    style OwnerSettings fill:#d9ead3,stroke:#93b886
    style ManagerProducts fill:#dce8f8,stroke:#91a9c8
    style ManagerSelect fill:#dce8f8,stroke:#91a9c8
    style ManagerInventory fill:#dce8f8,stroke:#91a9c8
    style ManagerTransfers fill:#dce8f8,stroke:#91a9c8
    style ManagerReports fill:#dce8f8,stroke:#91a9c8
    style ManagerEmployees fill:#dce8f8,stroke:#91a9c8
    style CashierSales fill:#fce5cd,stroke:#d6ad7d
    style CashierSelect fill:#fce5cd,stroke:#d6ad7d
    style CashierPayments fill:#fce5cd,stroke:#d6ad7d
    style CashierReceipts fill:#fce5cd,stroke:#d6ad7d
    style CashierReturns fill:#fce5cd,stroke:#d6ad7d
    style CashierLoyalty fill:#fce5cd,stroke:#d6ad7d
    style CustomerBrowse fill:#f4cccc,stroke:#cf8d8d
    style CustomerSelect fill:#f4cccc,stroke:#cf8d8d
    style CustomerPurchase fill:#f4cccc,stroke:#cf8d8d
    style CustomerRewards fill:#f4cccc,stroke:#cf8d8d
    style CustomerPoints fill:#f4cccc,stroke:#cf8d8d
```

## Quick Reference

| Step | Description |
|------|-------------|
| **1. Login** | Employee or customer authenticates via username/password |
| **2. Role selection** | System shows actions available to the Owner, Manager, Cashier, or Customer |
| **3. Perform actions** | User selects and performs a task available to their role |
| **4. Confirm changes** | User confirms to update the system or cancels the action |
| **5. Continue or logout** | User returns to role selection to continue, or logs out to end the session |

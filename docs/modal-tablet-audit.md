# Tablet Modal Responsiveness Audit

Scope: all modal, dialog, popup, preview, confirmation, and modal-like overlay components in the Owner, Manager, Cashier, Customer, Authentication, Reports, Inventory, Products, Store Management, Rewards, Settings/Profile, and AI Chatbot areas.

Target tablet viewports: 800 × 1280 portrait and 1280 × 800 landscape.

## Shared fixes applied

- Modal overlays are capped to the viewport and scroll vertically when necessary.
- Dialogs use responsive `max-width` and `max-height` limits based on `vw`/`dvh`.
- Long dialog content scrolls internally; headers and action/footer regions remain sticky where present.
- Forms, inputs, selects, textareas, date controls, and search fields can shrink without horizontal overflow.
- Two-column modal form grids stack at the 800px tablet width.
- Modal action buttons wrap instead of being clipped.
- Tables and table wrappers scroll horizontally when their columns cannot fit.
- QR codes, barcode previews, reward images, canvases, videos, and charts are constrained to their dialog width.
- Desktop modal dimensions and business logic are unchanged.

## Owner and Manager shared workspace

| Modal(s) updated | Responsiveness issue found | Fix applied |
|---|---|---|
| Profile details; email-change password verification; security PIN setup | Dynamically appended dialogs had no viewport height cap, so long profile/security content could leave the viewport. | Added viewport-capped cards, overlay scrolling, responsive controls, and sticky header/action regions. |
| Employee add/edit; employee details; employee activation/deactivation | Fixed dialog dimensions and multi-column forms could overflow or be cut off on tablet. | Capped dialog size, stacked form grids at 800px, enabled internal scrolling, and made actions wrap. |
| Manager cashier add/edit; cashier details; cashier activation/deactivation | Same employee-dialog structure and overflow risks as Owner employee management. | Applied the shared employee modal tablet rules to the Manager page. |
| Store add/edit; store details | Long store forms used fixed modal sizing and page-level overflow. | Added viewport caps, internal scrolling, stacked form fields, and sticky form actions. |
| Branch add/edit; branch details; branch deactivation confirmation | Detail/form content could exceed tablet height; footer actions could scroll out of view. | Added internal scrolling, responsive detail grids, and sticky header/footer behavior. |

## Products, barcode, discounts, and rewards

| Modal(s) updated | Responsiveness issue found | Fix applied |
|---|---|---|
| Owner/Manager item-delete confirmation | Confirmation cards relied on fixed maximum dimensions. | Added tablet viewport caps and safe internal scrolling. |
| Owner/Manager category editor; remove-category confirmation | Category forms and confirmation actions could be clipped at reduced height. | Added responsive dialog limits, shrinkable fields, and wrapping actions. |
| Owner/Manager discount editor | The long editor uses a large fixed modal and multi-section content. | Kept the save/header area visible, made the detail body scroll internally, and constrained all controls. |
| Owner/Manager add redeem item | Two-column reward fields remained side-by-side at 800px and long forms could exceed height. | Stacked the form grid at tablet portrait width and added internal modal scrolling. |
| Owner/Manager redeemable item add/edit | Image preview and long reward form could exceed the dialog viewport. | Constrained the dialog and image preview, enabled body scrolling, and kept actions visible. |
| Item saved confirmation; barcode-save confirmation | Body-appended confirmation dialogs were not covered by role-page modal constraints. | Added global tablet caps, overlay scrolling, and responsive action wrapping. |
| Similar-product warning; duplicate-item warning; add-category dialog | Body-appended transfer-style dialogs could overflow independently of the workspace page. | Added global transfer-dialog caps, sticky header/footer, shrinkable fields, and scrollable bodies. |
| Barcode regenerate confirmation; no-selection warning; print-label dialog; delete-barcode confirmation | Label/confirmation dialogs used fixed dimensions and barcode-related content needed responsive containment. | Added viewport limits, internal scrolling, responsive barcode/media sizing, and wrapping actions. |

## Inventory and purchasing

| Modal(s) updated | Responsiveness issue found | Fix applied |
|---|---|---|
| Owner/Manager inventory-count completion confirmation | Confirmation could extend beyond short landscape height. | Added viewport caps and internal scrolling. |
| Owner/Manager inventory-count group modal | Long grouped count forms lacked a tablet height safety limit. | Added capped dimensions, scroll containment, responsive fields, and wrapping actions. |
| Owner/Manager transfer details | Detail content and item tables could exceed both tablet width and height. | Added internal body scrolling, horizontal table scrolling, and sticky header/footer regions. |
| Receive-transfer confirmation; cancel/reject-transfer confirmation; transfer-success dialog | Action dialogs are appended dynamically and could escape the page-scoped modal rules. | Added global transfer-action containment and responsive action layout. |
| Owner/Manager stock-adjustment details | The full detail card and item table used large fixed dimensions. | Capped the card to the viewport and made the details/table regions scroll internally. |
| Owner/Manager purchase-order email dialog | Long email fields and textarea could exceed landscape height. | Added responsive control sizing, sticky header/footer, and a scrollable body. |
| Owner/Manager receive-purchase-order dialog | Wide item table and quantity inputs could overflow horizontally. | Made the receive body independently scrollable in both axes and kept actions visible. |
| Owner/Manager supplier notice | Body-appended notice was outside the normal role-page dialog scope. | Added global viewport caps, sticky notice header/actions, and responsive body scrolling. |

## Reports and customers

| Modal(s) updated | Responsiveness issue found | Fix applied |
|---|---|---|
| Customer details | Loyalty/transaction tables have fixed minimum widths and could overflow the detail card. | Added dialog height limits, a scrollable detail body, and horizontal table containment. |
| Owner/Manager receipt details | Receipt detail content can be long and includes dense item/payment information. | Added sticky detail header/actions, internal content scrolling, and responsive table/media containment. |
| Owner/Manager voided-sale/voided-item details | Long detail records could move the close/header region off screen. | Added viewport caps, sticky detail header, and a scrollable detail content area. |

## Cashier and POS

| Modal(s) updated | Responsiveness issue found | Fix applied |
|---|---|---|
| Product browser | Large table dialog could exceed short landscape height; filter columns and table overflow needed tablet rules. | Capped the panel, made filters responsive, and enabled two-axis table scrolling. |
| Discount selection | Long discount lists could exceed the tablet viewport. | Added viewport caps, internal scrolling, sticky header/actions, and responsive controls. |
| E-wallet/GCash reference | Form fields and notes could overflow vertically. | Added internal form scrolling, sticky header/actions, and shrinkable inputs/selects/textarea. |
| Confirm sale; reward validation; sale success; manager authorization; void item | Checkout cards used page-level scrolling and actions could disappear below the fold. | Added tablet height caps, sticky headers/actions, responsive fields, and wrapping buttons. |
| Branch switch | Branch list can grow beyond landscape height. | Preserved its internal list scroll and capped the full card to the viewport. |
| Receipt details; refund authorization; refund configuration; refund confirmation | Receipt/refund cards contain long forms and item tables. | Preserved the grid body scroll, added tablet caps, responsive form stacking, table containment, and wrapping actions. |
| Resume held order | Dialog needed a guaranteed viewport cap on short tablets. | Added responsive maximum dimensions and safe overlay scrolling. |
| Cashier lock/unlock/switch-account popup | Lock forms can grow when switching accounts or displaying errors. | Added viewport caps, internal scrolling, responsive controls, and wrapping action buttons. |

## Customer, Authentication, and AI

| Modal(s) updated | Responsiveness issue found | Fix applied |
|---|---|---|
| Customer reward QR dialog | It was constructed entirely with inline fixed styles, without a height cap or semantic dialog container. | Replaced layout-only inline sizing with responsive classes, added a semantic dialog, internal scrolling, and scalable QR media. |
| Account-activated confirmation | Used `100vh` only and had no explicit tablet overlay scrolling. | Added `dvh` viewport limits, responsive padding, and scroll containment. |
| Floating AI chatbot panel | Floating panel height relied on `vh` and needed explicit landscape tablet constraints. | Added tablet `dvh` caps, shrinkable body columns/controls, and responsive embedded media. |

## Audited with no separate modal change required

- No Bootstrap modal implementation is present in the project.
- The landing-page navigation overlay is a responsive navigation layer, not a dialog/modal.
- No standalone chart-only or image-lightbox modal exists; charts/images that appear inside the audited dialogs are covered by the shared responsive media rules.

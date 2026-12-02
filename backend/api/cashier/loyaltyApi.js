const express = require("express");
const {
  addCustomerPoints,
  calculateLoyaltyPointsForPurchase,
  listCustomerRedeemableRewards,
  lookupCustomerByQr,
  redeemCustomerReward,
  previewRewardByQrToken,
  finalizeRewardClaimByQrToken
} = require("../../services/customerLoyaltyService");
const { accessibleStoreIds } = require("../../utils/storeAccess");
const { httpError } = require("../../utils/httpError");

const router = express.Router();

router.get("/preview", async (req, res, next) => {
  try {
    const purchaseAmount = purchaseAmountFromBody(req.query || {});
    const points = purchaseAmount === null ? 0 : await calculateLoyaltyPointsForPurchase(purchaseAmount);
    res.json({ pointsEarned: points, points_earned: points });
  } catch (error) {
    next(error);
  }
});

router.get("/lookup", async (req, res, next) => {
  try {
    const value = req.query.code || req.query.qr || req.query.qrPayload || "";
    res.json(await listCustomerRedeemableRewards(value, branchContextFromRequest(req)));
  } catch (error) {
    next(error);
  }
});

router.get("/rewards", async (req, res, next) => {
  try {
    const value = req.query.code || req.query.qr || req.query.qrPayload || req.query.customerCode || req.query.customer_code || "";
    res.json(await listCustomerRedeemableRewards(value, branchContextFromRequest(req)));
  } catch (error) {
    next(error);
  }
});

router.post("/earn", async (req, res, next) => {
  try {
    const purchaseAmount = purchaseAmountFromBody(req.body || {});
    if (purchaseAmount === null) throw httpError(400, "Purchase amount is required to calculate loyalty points.");
    const points = await calculateLoyaltyPointsForPurchase(purchaseAmount);
    if (points <= 0) throw httpError(400, "This purchase does not meet the current loyalty earning rules.");
    const customer = await addCustomerPoints(
      req.body && (req.body.code || req.body.qr || req.body.qrPayload || req.body.customerId || req.body.customer_id),
      points,
      req.body && (req.body.reference || req.body.receiptNumber || req.body.receipt_number),
      branchContextFromRequest(req)
    );
    res.json({ message: "Customer points updated.", customer });
  } catch (error) {
    next(error);
  }
});

router.post("/redeem", async (req, res, next) => {
  try {
    const body = req.body || {};
    const code = body.code || body.qr || body.qrPayload || body.customerId || body.customer_id || "";
    const customer = await lookupCustomerByQr(code);
    const result = await redeemCustomerReward(
      { id: customer.id },
      body && (body.rewardId || body.reward_id || body.redeemItemId || body.redeem_item_id),
      branchContextFromRequest(req)
    );
    res.json(Object.assign({}, result, {
      customer: Object.assign({}, customer, {
        pointsBalance: result.pointsBalance,
        points_balance: result.points_balance
      })
    }));
  } catch (error) {
    next(error);
  }
});

router.post("/reward-preview", async (req, res, next) => {
  try {
    const token =
      req.body && (req.body.qrToken || req.body.qr_token || req.body.qr || req.body.qrPayload || req.body.qr_payload);

    if (!token) throw httpError(400, "QR token is required for reward preview.");

    const result = await previewRewardByQrToken(token, branchContextFromRequest(req));
    res.json(result);
  } catch (error) {
    next(error);
  }
});

router.post("/reward-finalize", async (req, res, next) => {
  try {
    const token =
      req.body && (req.body.qrToken || req.body.qr_token || req.body.qr || req.body.qrPayload || req.body.qr_payload);

    if (!token) throw httpError(400, "QR token is required for reward claim.");

    const result = await finalizeRewardClaimByQrToken(
      token,
      branchContextFromRequest(req)
    );

    res.json(result);
  } catch (error) {
    next(error);
  }
});

function purchaseAmountFromBody(body) {
  const value = body.amountSpent ?? body.amount_spent ?? body.purchaseAmount ?? body.purchase_amount ?? body.totalAmount ?? body.total_amount ?? body.amount;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function branchContextFromRequest(req) {
  const body = Object.assign({}, req.query || {}, req.body || {});
  const user = req.user || {};
  const requested = positiveId(body.storeId || body.store_id || body.branchId || body.branch_id);
  const allowedStoreIds = accessibleStoreIds(user);
  let storeId = requested || positiveId(user.branchId || user.branch_id || user.storeId || user.store_id);

  if (allowedStoreIds.length) {
    if (requested && !allowedStoreIds.includes(requested)) {
      throw httpError(403, "This cashier cannot record loyalty activity for the selected branch.");
    }
    if (!storeId && allowedStoreIds.length === 1) storeId = allowedStoreIds[0];
  }

  return {
    storeId,
    storeName: body.storeName || body.store_name || body.branchName || body.branch_name || user.storeName || user.store_name || user.branchName || user.branch_name || null,
    cashierId: positiveId(user.id),
    cashierName: user.fullName || user.full_name || user.name || user.username || user.email || null
  };
}

function positiveId(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

module.exports = router;
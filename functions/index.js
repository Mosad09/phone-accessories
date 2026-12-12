const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");

admin.initializeApp();
const db = admin.firestore();

/**
 * 1) Server-side Secure Order Creation
 * Calculates prices from Firestore `products`, validates stock atomically,
 * and prevents any client-side price or discount tampering.
 */
exports.createSecureOrder = onCall({ region: "europe-west1" }, async (request) => {
  const { items, customer, promoCode, shippingFee = 0 } = request.data || {};

  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    throw new HttpsError("invalid-argument", "Order must contain between 1 and 50 items.");
  }
  if (!customer?.name || !customer?.phone || !customer?.address) {
    throw new HttpsError("invalid-argument", "Missing required customer shipping details.");
  }

  const uid = request.auth ? request.auth.uid : null;
  const email = request.auth?.token?.email || customer.email || "";

  return await db.runTransaction(async (tx) => {
    let subtotal = 0;
    const verifiedItems = [];

    for (const item of items) {
      const qty = Math.floor(Number(item.quantity));
      if (!item.id || !Number.isFinite(qty) || qty < 1 || qty > 20) {
        throw new HttpsError("invalid-argument", "Invalid item or quantity.");
      }

      const productRef = db.collection("products").doc(String(item.id));
      const productSnap = await tx.get(productRef);
      if (!productSnap.exists) {
        throw new HttpsError("not-found", `Product ${item.id} does not exist.`);
      }

      const product = productSnap.data();
      const currentStock = Number(product.stock ?? 0);
      if (currentStock < qty) {
        throw new HttpsError("failed-precondition", `Insufficient stock for ${product.name || item.id}.`);
      }

      const unitPrice = Number(product.price);
      subtotal += unitPrice * qty;

      // Atomic stock decrement
      tx.update(productRef, { stock: currentStock - qty });

      verifiedItems.push({
        id: productSnap.id,
        name: product.name || "",
        price: unitPrice,
        quantity: qty,
        image: product.image || "",
        variant: item.variant || null,
      });
    }

    // Validate promo code server-side from settings/offers if provided
    let couponDiscount = 0;
    const cleanCode = typeof promoCode === "string" ? promoCode.trim().toUpperCase() : "";
    if (cleanCode) {
      const offersSnap = await tx.get(db.collection("settings").doc("offers"));
      const promos = offersSnap.exists ? (offersSnap.data().promoCodes || []) : [];
      const matched = promos.find((p) => String(p.code || "").toUpperCase() === cleanCode && p.active !== false);
      if (matched) {
        couponDiscount = matched.type === "fixed"
          ? Math.min(Number(matched.value || 0), subtotal)
          : Math.round((subtotal * Number(matched.value || 0)) / 100);
      }
    }

    const safeShipping = Math.max(0, Math.min(Number(shippingFee) || 0, 50000));
    const totalPrice = Math.max(0, subtotal - couponDiscount + safeShipping);

    const orderRef = db.collection("orders").doc();
    const orderData = {
      userId: uid,
      email,
      customer: {
        name: String(customer.name).slice(0, 120),
        phone: String(customer.phone).slice(0, 40),
        address: customer.address,
      },
      items: verifiedItems,
      subtotal,
      couponCode: cleanCode || null,
      couponDiscount,
      shippingFee: safeShipping,
      totalPrice,
      status: "pending",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    tx.set(orderRef, orderData);
    return { orderId: orderRef.id, totalPrice, couponDiscount };
  });
});

/**
 * 2) Admin Custom Claims Manager
 * Only an existing admin can grant or revoke admin privileges.
 */
exports.setAdminRole = onCall({ region: "europe-west1" }, async (request) => {
  if (!request.auth?.token?.admin) {
    throw new HttpsError("permission-denied", "Only admins can manage roles.");
  }
  const { targetUid, isAdmin } = request.data || {};
  if (!targetUid || typeof isAdmin !== "boolean") {
    throw new HttpsError("invalid-argument", "targetUid and boolean isAdmin are required.");
  }
  await admin.auth().setCustomUserClaims(targetUid, { admin: isAdmin });
  return { success: true, targetUid, admin: isAdmin };
});

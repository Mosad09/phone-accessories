import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import "bootstrap/dist/css/bootstrap.min.css";

import AnnouncementBar from "./components/AnnouncementBar";
import Navbar from "./components/Navbar";
import ProductCard from "./components/ProductCard";
import ProductDetailPage from "./components/ProductDetailPage";
import CartPage from "./components/CartPage";
import WishlistPage from "./components/WishlistPage";
import FilterSidebar from "./components/FilterSidebar";
import MobileFilterDrawer from "./components/MobileFilterDrawer";
import ActiveFilters from "./components/ActiveFilters";
import Pagination from "./components/Pagination";
import QuickViewModal from "./components/QuickViewModal";
import CompareModal from "./components/CompareModal";
import TrustBadges from "./components/TrustBadges";
import Footer from "./components/Footer";
import BackToTop from "./components/BackToTop";
import MobileBottomNav from "./components/MobileBottomNav";
import useUrlState from "./hooks/useUrlState";
import { filterAndSort } from "./utils/searchEngine";
import { auth, handleGoogleRedirectResult } from "./utils/firebase";
import { onAuthStateChanged } from "@firebase/auth";
import Profile from "./components/Profile";
import Orders from "./components/Orders";
import { syncUser, updateUserProfile } from "./services/db";
import {
  subscribeToProducts,
  saveOrderToFirestore,
  isUserAdmin,
  subscribeToUserNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  getCachedStoreSettings,
  subscribeToStoreSettings,
} from "./services/firestoreService";
import { applyThemeToDocument } from "./services/storeSettings";
import { toTitleCase } from "./utils/textUtils";
import { getLocalizedField } from "./utils/localization";
import {
  buildCartItemKey,
  formatPrice,
  getCartItemKey,
  getDiscountPercent,
  getEffectivePrice,
  getOriginalPrice,
  hasDiscount,
} from "./utils/pricing";
import AdminPanel from "./components/admin/AdminPanel";
import { useTranslation } from "react-i18next";

const MotionSection = motion.section;

const getPageFromPath = (pathname) => {
  const normalized = pathname.replace(/^\/+|\/+$/g, "");
  return normalized || "home";
};

function formatAddressForCheck(addr) {
  if (!addr) return "";
  if (typeof addr === "string") return addr;
  if (typeof addr === "object") {
    return [addr.governorate, addr.city, addr.detail]
      .filter(Boolean)
      .join(", ");
  }
  return "";
}

function App() {
  const location = useLocation();
  const routerNavigate = useNavigate();

  // ================= STATE =================
  const [storeSettings, setStoreSettings] = useState(() =>
    getCachedStoreSettings(),
  );
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [user, setUser] = useState(null);
  const [dbUser, setDbUser] = useState(null);
  const currentPage = getPageFromPath(location.pathname);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [notifications, setNotifications] = useState([]);
  const scrollBarRef = useRef(null);
  const [quickViewProduct, setQuickViewProduct] = useState(null);
  const [compareItems, setCompareItems] = useState([]);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [couponCode, setCouponCode] = useState(
    () => localStorage.getItem("veltrix_coupon") || "",
  );

  const { t, i18n } = useTranslation();
  const isArabic = i18n.language === "ar";

  useEffect(() => {
    document.documentElement.dir = i18n.dir();
    document.documentElement.lang = i18n.language;
  }, [i18n, i18n.language]);

  // ================= LIVE STORE SETTINGS =================
  useEffect(() => {
    return subscribeToStoreSettings(setStoreSettings);
  }, []);

  // ================= SCROLL PROGRESS =================
  useEffect(() => {
    let rafId = 0;
    const updateScrollBar = () => {
      rafId = 0;
      if (!scrollBarRef.current) return;
      const scrollTop = window.scrollY;
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      const pct =
        docHeight > 0
          ? Math.min(100, Math.round((scrollTop / docHeight) * 100))
          : 0;
      scrollBarRef.current.style.width = `${pct}%`;
    };
    const handleScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateScrollBar);
      }
    };
    updateScrollBar();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // ================= THEME STATE =================
  const [theme, setTheme] = useState(
    () => localStorage.getItem("theme") || "light",
  );

  useEffect(() => {
    if (theme === "dark") {
      document.body.classList.add("dark-mode");
    } else {
      document.body.classList.remove("dark-mode");
    }
    localStorage.setItem("theme", theme);
    applyThemeToDocument(storeSettings.theme, theme === "dark");

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute(
        "content",
        theme === "dark"
          ? "#11161b"
          : storeSettings.theme?.primaryColor || "#0f766e",
      );
    }
  }, [theme, storeSettings.theme]);

  useEffect(() => {
    if (location.pathname.startsWith("/product/")) return;

    const brandName = isArabic
      ? `${storeSettings.brand?.nameArPrimary || "فيل"}${storeSettings.brand?.nameArAccent || "تريكس"}`
      : `${storeSettings.brand?.namePrimary || "Vel"}${storeSettings.brand?.nameAccent || "trix"}`;
    const subtitle = isArabic
      ? storeSettings.hero?.titleAr || t("app.hero_title")
      : storeSettings.hero?.titleEn || t("app.hero_title");
    const desc = isArabic
      ? storeSettings.hero?.descAr || storeSettings.footer?.taglineAr || ""
      : storeSettings.hero?.descEn || storeSettings.footer?.taglineEn || "";
    const fullTitle = `${brandName} — ${subtitle}`;
    const canonicalUrl = `${window.location.origin}${location.pathname}`;

    document.title = fullTitle;

    const setMeta = (selector, attrName, attrVal, content) => {
      if (!content) return;
      let el = document.querySelector(selector);
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attrName, attrVal);
        document.head.appendChild(el);
      }
      el.setAttribute("content", content);
    };

    setMeta('meta[name="description"]', "name", "description", desc);
    setMeta('meta[property="og:title"]', "property", "og:title", fullTitle);
    setMeta(
      'meta[property="og:description"]',
      "property",
      "og:description",
      desc,
    );
    setMeta('meta[property="og:url"]', "property", "og:url", canonicalUrl);

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", canonicalUrl);
  }, [
    location.pathname,
    storeSettings.brand,
    storeSettings.hero,
    storeSettings.footer,
    isArabic,
    t,
  ]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const setCurrentPage = useCallback(
    (page) => {
      routerNavigate(`/${page === "home" ? "" : page}`);
    },
    [routerNavigate],
  );

  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem("cart");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [wishlist, setWishlist] = useState(() => {
    try {
      const saved = localStorage.getItem("wishlist");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // ================= URL STATE =================
  const { filters, updateFilters, clearFilters } = useUrlState();

  // ================= RESPONSIVE =================
  const [isMobile, setIsMobile] = useState(window.innerWidth < 992);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 992);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // ================= AUTH =================
  useEffect(() => {
    handleGoogleRedirectResult();
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          const syncedUser = await syncUser(currentUser);
          setDbUser(syncedUser);
          const adminStatus = await isUserAdmin(
            currentUser.uid,
            currentUser.email,
          );
          setIsAdmin(adminStatus);
        } catch (err) {
          console.error("Error syncing user:", err);
          setDbUser({
            name: currentUser.displayName,
            email: currentUser.email,
          });
          setIsAdmin(false);
        }
      } else {
        setDbUser(null);
        setIsAdmin(false);
        if (getPageFromPath(window.location.pathname) === "admin") {
          setCurrentPage("home");
        }
      }
      setIsAuthChecking(false);
    });
    return unsub;
  }, [setCurrentPage]);

  useEffect(() => {
    if (!user?.email) return undefined;
    return subscribeToUserNotifications(user.email, setNotifications);
  }, [user?.email]);

  const activeNotifications = useMemo(
    () => (user?.email ? notifications : []),
    [user?.email, notifications],
  );

  // ================= FETCH PRODUCTS FROM FIRESTORE =================
  useEffect(() => {
    const unsub = subscribeToProducts((firestoreProducts) => {
      const mapped = firestoreProducts.map((p) => ({
        id: p.id,
        name: toTitleCase(p.name || ""),
        nameAr: p.nameAr || "",
        costPrice: parseFloat(p.costPrice) || 0,
        sellPrice: parseFloat(p.sellPrice ?? p.price) || 0,
        price: parseFloat(p.sellPrice ?? p.price) || 0,
        discountPrice: p.discountPrice ? parseFloat(p.discountPrice) : null,
        image: p.image || (p.images && p.images[0]) || "",
        images: p.images || [],
        category: p.category || "",
        categoryAr: p.categoryAr || "",
        details: p.details || p.description || "",
        description: p.description || p.details || "",
        descriptionAr: p.descriptionAr || "",
        stock: Number(p.stock) || 0,
        sizes: p.sizes || [],
        colors: p.colors || [],
        featured: Boolean(p.featured),
      }));
      setProducts(mapped);
      setLoading(false);
    });
    return unsub;
  }, []);

  // ================= SAVE CART, WISHLIST & COUPON =================
  useEffect(() => {
    localStorage.setItem("cart", JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem("wishlist", JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    if (couponCode) {
      localStorage.setItem("veltrix_coupon", couponCode);
    } else {
      localStorage.removeItem("veltrix_coupon");
    }
  }, [couponCode]);

  // ================= DERIVED DATA =================
  const categories = useMemo(() => {
    return [...new Set(products.map((p) => p.category).filter(Boolean))];
  }, [products]);

  const categoryLabels = useMemo(() => {
    const labels = {};
    products.forEach((p) => {
      if (p.category) {
        labels[p.category] = isArabic ? p.categoryAr || p.category : p.category;
      }
    });
    return labels;
  }, [products, isArabic]);

  const priceRange = useMemo(() => {
    if (products.length === 0) return [0, 1000];
    const prices = products
      .map((p) => getEffectivePrice(p))
      .filter((v) => v > 0);
    if (prices.length === 0) return [0, 1000];
    return [Math.min(...prices), Math.max(...prices)];
  }, [products]);

  const productCounts = useMemo(() => {
    const counts = {};
    products.forEach((p) => {
      if (p.category) {
        counts[p.category] = (counts[p.category] || 0) + 1;
      }
    });
    return counts;
  }, [products]);

  const featuredProduct = useMemo(() => {
    return (
      products.find((product) => product.featured && product.image) ||
      products.find((product) => product.image) ||
      null
    );
  }, [products]);

  const dealProducts = useMemo(() => {
    return products
      .filter((p) => hasDiscount(p) && p.stock > 0)
      .sort((a, b) => getDiscountPercent(b) - getDiscountPercent(a))
      .slice(0, 4);
  }, [products]);

  const recentlyViewedIdsSnapshot = useMemo(() => {
    try {
      return JSON.parse(
        localStorage.getItem("recently_viewed_products") || "[]",
      );
    } catch {
      return [];
    }
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const recentlyViewedHome = useMemo(() => {
    if (!recentlyViewedIdsSnapshot.length || !products.length) return [];
    return recentlyViewedIdsSnapshot
      .map((id) => products.find((p) => p.id === id))
      .filter(Boolean)
      .slice(0, 4);
  }, [recentlyViewedIdsSnapshot, products]);

  // ================= FILTERED + SORTED =================
  const filteredProducts = useMemo(() => {
    return filterAndSort(products, {
      categories: filters.categories,
      minPrice: filters.minPrice,
      maxPrice: filters.maxPrice,
      search: filters.search,
      sort: filters.sort,
      inStockOnly: filters.inStockOnly,
      onSaleOnly: filters.onSaleOnly,
    });
  }, [
    products,
    filters.categories,
    filters.minPrice,
    filters.maxPrice,
    filters.search,
    filters.sort,
    filters.inStockOnly,
    filters.onSaleOnly,
  ]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredProducts.length / filters.perPage),
  );
  const safePage = Math.min(filters.page, totalPages);

  const paginatedProducts = useMemo(() => {
    const start = (safePage - 1) * filters.perPage;
    return filteredProducts.slice(start, start + filters.perPage);
  }, [filteredProducts, safePage, filters.perPage]);

  // ================= CART LOGIC =================
  const [cartPulse, setCartPulse] = useState(false);

  const addToCart = useCallback((product, quantity = 1, options = {}) => {
    const safeQuantity = Math.max(1, Number(quantity) || 1);
    const maxStock =
      Number(product.stock) > 0 ? Number(product.stock) : Infinity;
    const selectedColor = String(
      options.selectedColor || product.selectedColor || "",
    ).trim();
    const selectedSize = String(
      options.selectedSize || product.selectedSize || "",
    ).trim();
    const cartKey = buildCartItemKey(product.id, {
      selectedColor,
      selectedSize,
    });

    setCartPulse(true);
    setTimeout(() => setCartPulse(false), 300);

    setCart((prev) => {
      const existing = prev.find((p) => getCartItemKey(p) === cartKey);
      if (existing) {
        return prev.map((p) =>
          getCartItemKey(p) === cartKey
            ? { ...p, qty: Math.min(maxStock, p.qty + safeQuantity) }
            : p,
        );
      }
      return [
        ...prev,
        {
          ...product,
          selectedColor,
          selectedSize,
          cartKey,
          qty: Math.min(maxStock, safeQuantity),
        },
      ];
    });
  }, []);

  const updateQuantity = useCallback((itemKeyOrId, newQty) => {
    const safeQty = Math.max(1, Number(newQty) || 1);
    setCart((prev) =>
      prev.map((p) =>
        getCartItemKey(p) === itemKeyOrId || p.id === itemKeyOrId
          ? { ...p, qty: safeQty }
          : p,
      ),
    );
  }, []);

  const removeFromCart = useCallback((itemKeyOrId) => {
    setCart((prev) =>
      prev.filter(
        (p) => getCartItemKey(p) !== itemKeyOrId && p.id !== itemKeyOrId,
      ),
    );
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    setCouponCode("");
  }, []);

  // ================= WISHLIST LOGIC =================
  const addToWishlist = useCallback((product) => {
    setWishlist((prev) => {
      if (prev.some((p) => p.id === product.id)) return prev;
      return [...prev, product];
    });
  }, []);

  const removeFromWishlist = useCallback((id) => {
    setWishlist((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const clearWishlist = useCallback(() => {
    setWishlist([]);
  }, []);

  // ================= COMPARE LOGIC =================
  const toggleCompare = useCallback((product) => {
    setCompareItems((prev) => {
      if (prev.some((item) => item.id === product.id)) {
        return prev.filter((item) => item.id !== product.id);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), product];
      }
      return [...prev, product];
    });
  }, []);

  const wishlistIdSet = useMemo(
    () => new Set(wishlist.map((p) => p.id)),
    [wishlist],
  );
  const compareIdSet = useMemo(
    () => new Set(compareItems.map((item) => item.id)),
    [compareItems],
  );

  const isInCompare = useCallback((id) => compareIdSet.has(id), [compareIdSet]);

  // ================= CHECKOUT → FIRESTORE =================
  const handleOrderConfirmed = async (orderData) => {
    try {
      if (user?.uid) {
        const existingAddressString = formatAddressForCheck(dbUser?.address);
        const shouldPreserveStructuredAddress =
          typeof dbUser?.address === "object" &&
          dbUser.address !== null &&
          orderData.address === existingAddressString;

        const updatedProfile = await updateUserProfile(user.uid, {
          name:
            orderData.customerName || dbUser?.name || user.displayName || "",
          phone: orderData.phone || "",
          email: orderData.email || user.email || "",
          address: shouldPreserveStructuredAddress
            ? dbUser.address
            : orderData.address || "",
        });
        setDbUser(updatedProfile);
      }

      const firestoreOrder = {
        ...orderData,
        email: orderData.email || user?.email || "",
        userId: user?.uid || null,
        language: isArabic ? "ar" : "en",
      };
      await saveOrderToFirestore(firestoreOrder);
    } catch (err) {
      console.error("Failed to save order to Firestore:", err);
    }
    setCart([]);
    setCouponCode("");
    setCurrentPage("orders");
  };

  // ================= FILTER HANDLERS =================
  const handleCategoryToggle = useCallback(
    (cat) => {
      const current = filters.categories;
      const updated = current.includes(cat)
        ? current.filter((c) => c !== cat)
        : [...current, cat];
      updateFilters({ categories: updated });
    },
    [filters.categories, updateFilters],
  );

  const handleSelectSingleCategory = useCallback(
    (cat) => {
      updateFilters({ categories: cat ? [cat] : [] });
    },
    [updateFilters],
  );

  const handlePriceChange = useCallback(
    (min, max) => updateFilters({ minPrice: min, maxPrice: max }),
    [updateFilters],
  );

  const handleSortChange = useCallback(
    (sort) => updateFilters({ sort }),
    [updateFilters],
  );
  const handleSearchChange = useCallback(
    (search) => updateFilters({ search }),
    [updateFilters],
  );
  const handleToggleInStock = useCallback(
    (next) => updateFilters({ inStockOnly: Boolean(next) }),
    [updateFilters],
  );
  const handleToggleOnSale = useCallback(
    (next) => updateFilters({ onSaleOnly: Boolean(next) }),
    [updateFilters],
  );
  const handlePageChange = useCallback(
    (page) => updateFilters({ page }),
    [updateFilters],
  );
  const handlePerPageChange = useCallback(
    (perPage) => updateFilters({ perPage }),
    [updateFilters],
  );

  const handleRemoveCategory = useCallback(
    (cat) =>
      updateFilters({
        categories: filters.categories.filter((c) => c !== cat),
      }),
    [filters.categories, updateFilters],
  );

  const handleClearPrice = useCallback(
    () => updateFilters({ minPrice: 0, maxPrice: Infinity }),
    [updateFilters],
  );
  const handleClearSearch = useCallback(
    () => updateFilters({ search: "" }),
    [updateFilters],
  );
  const handleClearSort = useCallback(
    () => updateFilters({ sort: "default" }),
    [updateFilters],
  );

  const hasActiveFilters =
    filters.categories.length > 0 ||
    filters.minPrice > 0 ||
    (filters.maxPrice < Infinity && filters.maxPrice < priceRange[1]) ||
    Boolean(filters.search) ||
    Boolean(filters.inStockOnly) ||
    Boolean(filters.onSaleOnly) ||
    (filters.sort && filters.sort !== "default");

  const heroCfg = storeSettings.hero || {};
  const heroTitle = isArabic
    ? heroCfg.titleAr || heroCfg.titleEn
    : heroCfg.titleEn;
  const heroKicker = isArabic
    ? heroCfg.kickerAr || heroCfg.kickerEn
    : heroCfg.kickerEn;
  const heroSlogan = isArabic
    ? heroCfg.sloganAr || heroCfg.sloganEn
    : heroCfg.sloganEn;
  const heroDesc = isArabic ? heroCfg.descAr || heroCfg.descEn : heroCfg.descEn;
  const shopCta = isArabic
    ? heroCfg.shopCtaAr || t("app.shop_now")
    : heroCfg.shopCtaEn || t("app.shop_now");
  const trackCta = isArabic
    ? heroCfg.trackCtaAr || t("app.track_order")
    : heroCfg.trackCtaEn || t("app.track_order");

  const isTrustVisible =
    storeSettings.trustBadges?.enabled !== false &&
    storeSettings.sections?.find((s) => s.id === "trust")?.visible !== false;

  const renderHomeSection = (section) => {
    if (!section?.visible) return null;

    switch (section.id) {
      case "hero":
        if (hasActiveFilters) return null;
        return (
          <MotionSection
            key="hero"
            className="hero-section premium-hero"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="hero-copy">
              {heroKicker && <span className="hero-kicker">{heroKicker}</span>}
              <h1 className="hero-title fw-bold">{heroTitle}</h1>
              {heroSlogan && <p className="hero-slogan">{heroSlogan}</p>}
              {heroDesc && <p className="hero-desc">{heroDesc}</p>}
              <div className="hero-actions">
                <button
                  type="button"
                  className="btn hero-cta-primary"
                  onClick={() =>
                    document.getElementById("shop-products")?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    })
                  }
                >
                  {shopCta}
                  <i className="bi bi-arrow-down ms-1"></i>
                </button>
                <button
                  type="button"
                  className="btn hero-cta-secondary"
                  onClick={() => setCurrentPage("orders")}
                >
                  {trackCta}
                </button>
              </div>
              {heroCfg.showStatsStrip !== false && (
                <div className="hero-stats-strip">
                  <span>
                    <i className="bi bi-shield-check me-1"></i>
                    {isArabic ? heroCfg.stat1Ar : heroCfg.stat1En}
                  </span>
                  <span>
                    <i className="bi bi-lightning-charge me-1"></i>
                    {isArabic ? heroCfg.stat2Ar : heroCfg.stat2En}
                  </span>
                  <span>
                    <i className="bi bi-cash-coin me-1"></i>
                    {isArabic ? heroCfg.stat3Ar : heroCfg.stat3En}
                  </span>
                </div>
              )}
            </div>
            {heroCfg.showFeaturedCard !== false && featuredProduct && (
              <div
                className="hero-product"
                onClick={() => routerNavigate(`/product/${featuredProduct.id}`)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    routerNavigate(`/product/${featuredProduct.id}`);
                  }
                }}
                role="link"
                tabIndex={0}
              >
                <span className="hero-product-label">
                  {t("app.featured_product")}
                </span>
                <img
                  src={featuredProduct.image}
                  alt={
                    getLocalizedField(featuredProduct, "name") ||
                    featuredProduct.name
                  }
                  decoding="async"
                  fetchPriority="high"
                />
                <div className="hero-product-meta">
                  <strong>
                    {getLocalizedField(featuredProduct, "name") ||
                      featuredProduct.name}
                  </strong>
                  <span className="tabular-nums">
                    {t("navbar.currency")}{" "}
                    {formatPrice(
                      getEffectivePrice(featuredProduct),
                      i18n.language,
                    )}
                  </span>
                </div>
              </div>
            )}
          </MotionSection>
        );

      case "categories":
        if (categories.length === 0) return null;
        return (
          <section
            key="categories"
            className="category-strip-section"
            aria-label={t("app.browse_categories")}
          >
            <div className="category-pills-scroll">
              <button
                type="button"
                className={`category-quick-pill ${filters.categories.length === 0 ? "active" : ""}`}
                onClick={() => handleSelectSingleCategory("")}
              >
                <i className="bi bi-grid-fill me-1"></i>
                {t("app.all_categories")}
                <span className="pill-count">{products.length}</span>
              </button>
              {categories.map((cat) => {
                const isSelected = filters.categories.includes(cat);
                return (
                  <button
                    type="button"
                    key={cat}
                    className={`category-quick-pill ${isSelected ? "active" : ""}`}
                    onClick={() => handleCategoryToggle(cat)}
                  >
                    {categoryLabels[cat] || cat}
                    <span className="pill-count">
                      {productCounts[cat] || 0}
                    </span>
                  </button>
                );
              })}
              {dealProducts.length > 0 && (
                <button
                  type="button"
                  className={`category-quick-pill promo-pill ${filters.onSaleOnly ? "active" : ""}`}
                  onClick={() => handleToggleOnSale(!filters.onSaleOnly)}
                >
                  <i className="bi bi-fire me-1"></i>
                  {t("filters.on_sale_only")}
                </button>
              )}
            </div>
          </section>
        );

      case "deals":
        if (hasActiveFilters || dealProducts.length === 0) return null;
        return (
          <section key="deals" className="flash-deals-section mb-4">
            <div className="d-flex align-items-center justify-content-between mb-3 flex-wrap gap-2">
              <div>
                <h4 className="fw-bold mb-0 d-flex align-items-center gap-2">
                  <span className="flash-deals-icon">
                    <i className="bi bi-lightning-fill"></i>
                  </span>
                  {t("app.flash_deals")}
                </h4>
                <small className="text-muted-custom">
                  {t("app.flash_deals_sub")}
                </small>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-primary-custom rounded-pill px-3"
                onClick={() =>
                  updateFilters({ onSaleOnly: true, sort: "discount" })
                }
              >
                {t("app.view_details")}
                <i className="bi bi-arrow-right ms-1 rtl-flip"></i>
              </button>
            </div>
            <div className="deals-strip-grid">
              {dealProducts.map((deal) => (
                <div
                  key={deal.id}
                  className="deal-mini-card"
                  onClick={() => routerNavigate(`/product/${deal.id}`)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      routerNavigate(`/product/${deal.id}`);
                    }
                  }}
                  role="link"
                  tabIndex={0}
                >
                  <span className="product-sale-badge tabular-nums">
                    -{getDiscountPercent(deal)}%
                  </span>
                  <img
                    src={deal.image}
                    alt={getLocalizedField(deal, "name")}
                    loading="lazy"
                    decoding="async"
                    className="deal-mini-img"
                  />
                  <div className="deal-mini-info">
                    <h6 className="text-truncate fw-bold mb-1">
                      {toTitleCase(getLocalizedField(deal, "name"))}
                    </h6>
                    <div className="d-flex align-items-baseline gap-2 flex-wrap tabular-nums">
                      <span className="fw-bold text-success">
                        {t("navbar.currency")}{" "}
                        {formatPrice(getEffectivePrice(deal), i18n.language)}
                      </span>
                      <small className="text-muted-custom text-decoration-line-through">
                        {formatPrice(getOriginalPrice(deal), i18n.language)}
                      </small>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );

      case "catalog":
        return (
          <div key="catalog" className="shop-layout" id="shop-products">
            {!isMobile && (
              <FilterSidebar
                categories={categories}
                categoryLabels={categoryLabels}
                productCounts={productCounts}
                selectedCategories={filters.categories}
                minPrice={filters.minPrice}
                maxPrice={filters.maxPrice}
                priceRange={priceRange}
                sort={filters.sort}
                inStockOnly={filters.inStockOnly}
                onSaleOnly={filters.onSaleOnly}
                onCategoryToggle={handleCategoryToggle}
                onPriceChange={handlePriceChange}
                onSortChange={handleSortChange}
                onToggleInStock={handleToggleInStock}
                onToggleOnSale={handleToggleOnSale}
                onClearFilters={clearFilters}
              />
            )}

            <div className="shop-main">
              <ActiveFilters
                totalResults={filteredProducts.length}
                currentPageResults={paginatedProducts.length}
                selectedCategories={filters.categories}
                categoryLabels={categoryLabels}
                minPrice={filters.minPrice}
                maxPrice={filters.maxPrice}
                priceRange={priceRange}
                search={filters.search}
                sort={filters.sort}
                inStockOnly={filters.inStockOnly}
                onSaleOnly={filters.onSaleOnly}
                onRemoveCategory={handleRemoveCategory}
                onClearPrice={handleClearPrice}
                onClearSearch={handleClearSearch}
                onClearSort={handleClearSort}
                onClearInStock={() => handleToggleInStock(false)}
                onClearOnSale={() => handleToggleOnSale(false)}
                onClearAll={clearFilters}
              />

              {loading ? (
                <div className="row">
                  {[...Array(8)].map((_, i) => (
                    <div
                      key={i}
                      className="col-6 col-sm-6 col-md-4 col-lg-4 mb-3 mb-md-4"
                    >
                      <div className="skeleton skeleton-card"></div>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  {paginatedProducts.length === 0 ? (
                    <div className="text-center py-5">
                      <i
                        className="bi bi-search text-muted-custom"
                        style={{ fontSize: "3rem" }}
                      ></i>
                      <h4 className="mt-3 text-muted-custom">
                        {t("app.no_products")}
                      </h4>
                      <p className="text-muted-custom opacity-75">
                        {t("app.try_adjusting")}
                      </p>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          className="btn btn-outline-custom mt-2"
                          onClick={clearFilters}
                        >
                          {t("app.clear_filters")}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="row product-grid-animated">
                      {paginatedProducts.map((p) => (
                        <ProductCard
                          key={p.id}
                          product={p}
                          addToCart={addToCart}
                          addToWishlist={addToWishlist}
                          isInWishlist={wishlistIdSet.has(p.id)}
                          onQuickView={setQuickViewProduct}
                          onToggleCompare={toggleCompare}
                          isInCompare={isInCompare(p.id)}
                        />
                      ))}
                    </div>
                  )}

                  {filteredProducts.length > 0 && (
                    <Pagination
                      currentPage={safePage}
                      totalPages={totalPages}
                      perPage={filters.perPage}
                      onPageChange={handlePageChange}
                      onPerPageChange={handlePerPageChange}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        );

      case "recent":
        if (hasActiveFilters || recentlyViewedHome.length === 0) return null;
        return (
          <section key="recent" className="mt-5 mb-2">
            <h4 className="fw-bold mb-3">{t("app.recently_viewed")}</h4>
            <div className="row product-grid-animated">
              {recentlyViewedHome.map((item) => (
                <ProductCard
                  key={`recent-${item.id}`}
                  product={item}
                  addToCart={addToCart}
                  addToWishlist={addToWishlist}
                  isInWishlist={wishlistIdSet.has(item.id)}
                  onQuickView={setQuickViewProduct}
                  onToggleCompare={toggleCompare}
                  isInCompare={isInCompare(item.id)}
                />
              ))}
            </div>
          </section>
        );

      case "trust":
        return null; // Rendered dynamically via homeTrustPosition below

      default:
        return null;
    }
  };

  // ================= UI =================
  return (
    <div className="app-shell">
      <div className="scroll-progress-track" aria-hidden="true">
        <div className="scroll-progress-bar" ref={scrollBarRef}></div>
      </div>

      <AnnouncementBar
        config={storeSettings.announcement}
        onApplyCoupon={(code) => setCouponCode(code)}
      />

      <Navbar
        cartCount={cart.reduce((sum, item) => sum + item.qty, 0)}
        wishlistCount={wishlist.length}
        notifications={activeNotifications}
        notificationCount={
          activeNotifications.filter((notification) => !notification.read)
            .length
        }
        onMarkNotificationRead={markNotificationAsRead}
        onMarkAllNotificationsRead={() =>
          markAllNotificationsAsRead(activeNotifications)
        }
        brand={storeSettings.brand}
        onShowInstallGuide={() => setShowInstallGuide(true)}
        search={filters.search}
        onSearchChange={handleSearchChange}
        cartPulse={cartPulse}
        products={products}
        onToggleFilters={() => setShowMobileFilters(!showMobileFilters)}
        isMobile={isMobile}
        user={user}
        dbUser={dbUser}
        navigate={setCurrentPage}
        isAdmin={isAdmin}
        pathname={location.pathname}
        theme={theme}
        toggleTheme={toggleTheme}
      />

      <MobileFilterDrawer
        isOpen={isMobile && currentPage === "home" && showMobileFilters}
        onClose={() => setShowMobileFilters(false)}
        categories={categories}
        categoryLabels={categoryLabels}
        productCounts={productCounts}
        selectedCategories={filters.categories}
        minPrice={filters.minPrice}
        maxPrice={filters.maxPrice}
        priceRange={priceRange}
        sort={filters.sort}
        inStockOnly={filters.inStockOnly}
        onSaleOnly={filters.onSaleOnly}
        onCategoryToggle={handleCategoryToggle}
        onPriceChange={handlePriceChange}
        onSortChange={handleSortChange}
        onToggleInStock={handleToggleInStock}
        onToggleOnSale={handleToggleOnSale}
        onClearFilters={clearFilters}
      />

      <main className="app-main">
        <Routes>
          <Route
            path="/product/:id"
            element={
              <ProductDetailPage
                products={products}
                addToCart={addToCart}
                addToWishlist={addToWishlist}
                isInWishlist={(id) => wishlistIdSet.has(id)}
                onQuickView={setQuickViewProduct}
                onToggleCompare={toggleCompare}
                isInCompare={isInCompare}
                navigate={setCurrentPage}
                user={user}
                dbUser={dbUser}
              />
            }
          />
          <Route
            path="*"
            element={
              isAuthChecking ? (
                <div className="container py-5 text-center">
                  <div
                    className="spinner-border text-primary-custom"
                    role="status"
                  >
                    <span className="visually-hidden">{t("app.loading")}</span>
                  </div>
                </div>
              ) : currentPage === "admin" ? (
                isAdmin ? (
                  <AdminPanel navigate={setCurrentPage} />
                ) : (
                  <div className="container py-5 text-center">
                    <i className="bi bi-shield-lock fs-1 text-muted-custom"></i>
                    <h3 className="mt-3">{t("app.admin_required")}</h3>
                    <p className="text-muted-custom mb-4">
                      {t("app.admin_permission_denied")}
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary-custom rounded-pill px-4"
                      onClick={() => setCurrentPage("home")}
                    >
                      {t("app.back_to_store")}
                    </button>
                  </div>
                )
              ) : currentPage === "profile" ? (
                <Profile user={user} dbUser={dbUser} setDbUser={setDbUser} />
              ) : currentPage === "orders" ? (
                <Orders
                  user={user}
                  navigate={setCurrentPage}
                  addToCart={addToCart}
                />
              ) : currentPage === "cart" ? (
                <CartPage
                  cart={cart}
                  updateQuantity={updateQuantity}
                  removeFromCart={removeFromCart}
                  clearCart={clearCart}
                  couponCode={couponCode}
                  onApplyCoupon={(code) => setCouponCode(code)}
                  onClearCoupon={() => setCouponCode("")}
                  storeSettings={storeSettings}
                  navigate={setCurrentPage}
                  user={user}
                  dbUser={dbUser}
                  onOrderConfirmed={handleOrderConfirmed}
                />
              ) : currentPage === "wishlist" ? (
                <WishlistPage
                  wishlist={wishlist}
                  removeFromWishlist={removeFromWishlist}
                  clearWishlist={clearWishlist}
                  addToCart={addToCart}
                  navigate={setCurrentPage}
                />
              ) : (
                <>
                  {storeSettings.sections.map((section) =>
                    section.id === "trust" ? (
                      isTrustVisible ? (
                        <TrustBadges
                          key="trust-inline"
                          config={storeSettings.trustBadges}
                        />
                      ) : null
                    ) : (
                      <div
                        key={`wrap-${section.id}`}
                        className="container mt-3 mt-md-4 home-page-block"
                      >
                        {renderHomeSection(section)}
                      </div>
                    ),
                  )}
                </>
              )
            }
          />
        </Routes>
      </main>

      {currentPage !== "home" && currentPage !== "admin" && isTrustVisible && (
        <TrustBadges config={storeSettings.trustBadges} />
      )}

      {currentPage !== "admin" && (
        <Footer
          config={storeSettings.footer}
          brand={storeSettings.brand}
          categories={categories}
          categoryLabels={categoryLabels}
          navigate={setCurrentPage}
          onSelectCategory={handleSelectSingleCategory}
          onFilterDeals={() =>
            updateFilters({ onSaleOnly: true, sort: "discount" })
          }
          onShowInstallGuide={() => setShowInstallGuide(true)}
        />
      )}

      {compareItems.length > 0 && (
        <div
          className="compare-floating-bar"
          role="region"
          aria-label={t("compare.title")}
        >
          <div className="container compare-floating-inner">
            <div className="d-flex align-items-center gap-2 overflow-auto">
              <span className="fw-semibold small text-nowrap">
                {t("compare.bar_label", { count: compareItems.length })}
              </span>
              <div className="d-flex gap-2">
                {compareItems.map((item) => (
                  <div key={item.id} className="compare-tray-thumb">
                    <img
                      src={item.image}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                    <button
                      type="button"
                      onClick={() => toggleCompare(item)}
                      aria-label={t("cart.remove")}
                    >
                      <i className="bi bi-x"></i>
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="d-flex gap-2 flex-shrink-0">
              <button
                type="button"
                className="btn btn-sm btn-outline-light rounded-pill px-3"
                onClick={() => setCompareItems([])}
              >
                {t("compare.clear")}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary-custom rounded-pill px-3 fw-semibold"
                onClick={() => setShowCompareModal(true)}
              >
                <i className="bi bi-arrow-left-right me-1"></i>
                {t("compare.compare_now")} ({compareItems.length})
              </button>
            </div>
          </div>
        </div>
      )}

      <QuickViewModal
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
        addToCart={addToCart}
        addToWishlist={addToWishlist}
        isInWishlist={(id) => wishlist.some((item) => item.id === id)}
        onToggleCompare={toggleCompare}
        isInCompare={isInCompare}
      />

      <CompareModal
        isOpen={showCompareModal}
        onClose={() => setShowCompareModal(false)}
        items={compareItems}
        onRemove={(id) =>
          setCompareItems((prev) => prev.filter((item) => item.id !== id))
        }
        addToCart={addToCart}
      />

      {showInstallGuide &&
        createPortal(
          <div
            className="checkout-modal-overlay"
            onClick={() => setShowInstallGuide(false)}
          >
            <div
              className="checkout-modal p-4"
              style={{ maxWidth: 440 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h5 className="fw-bold mb-0">
                  <i className="bi bi-phone text-primary-custom me-2"></i>
                  {t("footer.install_ios_title")}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  aria-label={t("product.close", { defaultValue: "Close" })}
                  onClick={() => setShowInstallGuide(false)}
                ></button>
              </div>
              <p className="small text-muted-custom mb-3">
                {t("footer.install_ios_desc")}
              </p>
              <div className="p-3 rounded-3 border install-guide-box mb-3 small">
                <div className="fw-bold mb-1">
                  <i className="bi bi-apple me-1"></i> iPhone (Safari):
                </div>
                <ol className="mb-0 ps-3">
                  <li>
                    Tap the <strong>Share</strong> icon (
                    <i className="bi bi-box-arrow-up"></i>) at the bottom bar.
                  </li>
                  <li>
                    Tap <strong>Add to Home Screen</strong>.
                  </li>
                  <li>
                    Tap <strong>Add</strong> in the top-right corner.
                  </li>
                </ol>
              </div>
              <div className="p-3 rounded-3 border install-guide-box small">
                <div className="fw-bold mb-1">
                  <i className="bi bi-android2 me-1"></i> Android (Chrome):
                </div>
                <ol className="mb-0 ps-3">
                  <li>
                    Tap <strong>⋮ Menu</strong> in Chrome.
                  </li>
                  <li>
                    Tap <strong>Install app</strong> /{" "}
                    <strong>Add to Home screen</strong>.
                  </li>
                </ol>
              </div>
            </div>
          </div>,
          document.body,
        )}

      <BackToTop hasCompareBar={compareItems.length > 0} />
      {currentPage !== "admin" && (
        <MobileBottomNav
          cartCount={cart.reduce((sum, item) => sum + item.qty, 0)}
          wishlistCount={wishlist.length}
          user={user}
        />
      )}
    </div>
  );
}

export default App;

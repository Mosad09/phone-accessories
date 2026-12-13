import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { getSuggestions } from "../utils/searchEngine";
import { loginWithGoogle, logout } from "../utils/firebase";
import { useTranslation } from "react-i18next";
import { getLocalizedField } from "../utils/localization";
import { formatPrice, getEffectivePrice } from "../utils/pricing";
import BrandLogo from "./BrandLogo";
import { usePwaInstall } from "../hooks/usePwaInstall";

function Navbar({
  cartCount,
  wishlistCount,
  notifications = [],
  notificationCount = 0,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  brand,
  onShowInstallGuide,
  search,
  onSearchChange,
  cartPulse,
  products,
  onToggleFilters,
  isMobile,
  user,
  dbUser,
  navigate,
  isAdmin,
  pathname,
  theme,
  toggleTheme,
}) {
  const { t, i18n } = useTranslation();
  const { canPrompt, isIos, isInstalled, promptInstall } = usePwaInstall();
  const [inputValue, setInputValue] = useState(search || "");
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const wrapperRef = useRef(null);
  const inputRef = useRef(null);
  const debounceRef = useRef(null);
  const userDropdownRef = useRef(null);
  const userMenuButtonRef = useRef(null);
  const userMenuRef = useRef(null);
  const seenNotifIdsRef = useRef(null);
  const toastTimerRef = useRef(null);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [liveToast, setLiveToast] = useState(null);
  const [userMenuPosition, setUserMenuPosition] = useState({ top: 0, left: 12 });

  const isArabic = i18n.language === "ar";
  const languageLabel = isArabic ? "English" : "عربي";
  const brandFirst = isArabic
    ? brand?.nameArPrimary || t("navbar.brand_vel")
    : brand?.namePrimary || t("navbar.brand_vel");
  const brandSecond = isArabic
    ? brand?.nameArAccent || t("navbar.brand_trix")
    : brand?.nameAccent || t("navbar.brand_trix");

  const searchPlaceholder = isMobile
    ? t("navbar.search_placeholder").replace(/\s*\([^)]*\/\)/i, "").trim()
    : t("navbar.search_placeholder");

  const activeRoute = (() => {
    const normalizedPath = (pathname || "/").split(/[?#]/)[0].replace(/\/+$/g, "") || "/";
    if (normalizedPath === "/" || normalizedPath === "/home") return "home";
    if (normalizedPath === "/orders") return "orders";
    if (normalizedPath === "/profile") return "profile";
    if (normalizedPath === "/wishlist") return "wishlist";
    if (normalizedPath === "/admin" || normalizedPath.startsWith("/admin/")) return "admin";
    return "";
  })();

  const getMenuItemClassName = (route, extraClass = "") => {
    const classes = ["dropdown-item", "d-flex", "align-items-center", "justify-content-between"];
    if (extraClass) classes.push(extraClass);
    if (activeRoute === route) classes.push("active-route");
    return classes.join(" ");
  };

  // Reset seen notifications when user signs in/out
  useEffect(() => {
    seenNotifIdsRef.current = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLiveToast(null);
  }, [user?.uid]);

  // Trigger real-time Toast only for brand-new unread notifications
  useEffect(() => {
    if (!user) return;
    if (seenNotifIdsRef.current === null) {
      seenNotifIdsRef.current = new Set(notifications.map((n) => n.id));
      return;
    }

    const newestUnread = notifications.find(
      (n) => !n.read && n.id && !seenNotifIdsRef.current.has(n.id)
    );

    notifications.forEach((n) => {
      if (n.id) seenNotifIdsRef.current.add(n.id);
    });

    if (newestUnread) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLiveToast(newestUnread);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setLiveToast(null);
      }, 6000);
    }
  }, [notifications, user]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const updateUserMenuPosition = useCallback(() => {
    const button = userMenuButtonRef.current;
    if (!button) return;

    const rect = button.getBoundingClientRect();
    const menuWidth = userMenuRef.current?.offsetWidth || 260;
    const menuHeight = userMenuRef.current?.offsetHeight || 360;
    const visualViewport = window.visualViewport;
    const viewportPadding = 12;
    const viewportLeft = visualViewport?.offsetLeft || 0;
    const viewportTop = visualViewport?.offsetTop || 0;
    const viewportRight = viewportLeft + (visualViewport?.width || window.innerWidth);
    const viewportBottom = viewportTop + (visualViewport?.height || window.innerHeight);
    const maxLeft = viewportRight - menuWidth - viewportPadding;
    const maxTop = viewportBottom - menuHeight - viewportPadding;
    const preferredLeft = rect.right - menuWidth;
    const spaceBelow = viewportBottom - rect.bottom - viewportPadding;
    const spaceAbove = rect.top - viewportTop - viewportPadding;
    const shouldOpenAbove = menuHeight > spaceBelow && spaceAbove > spaceBelow;
    const preferredTop = shouldOpenAbove ? rect.top - menuHeight - 8 : rect.bottom + 8;
    const minLeft = viewportLeft + viewportPadding;
    const minTop = viewportTop + viewportPadding;
    const safeLeft = Math.min(Math.max(minLeft, preferredLeft), Math.max(minLeft, maxLeft));
    const safeTop = Math.min(Math.max(minTop, preferredTop), Math.max(minTop, maxTop));

    const nextPosition = {
      top: Math.round(safeTop),
      left: Math.round(safeLeft),
    };

    setUserMenuPosition((prev) =>
      prev.top === nextPosition.top && prev.left === nextPosition.left ? prev : nextPosition
    );
  }, []);

  const setUserMenuNode = useCallback(
    (node) => {
      userMenuRef.current = node;
      if (node) requestAnimationFrame(updateUserMenuPosition);
    },
    [updateUserMenuPosition]
  );

  useEffect(() => {
    const handleClick = (e) => {
      const clickedToggle = userDropdownRef.current?.contains(e.target);
      const clickedMenu = userMenuRef.current?.contains(e.target);
      if (!clickedToggle && !clickedMenu) {
        setShowUserMenu(false);
        setShowNotifications(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  useEffect(() => {
    const handleSlashShortcut = (e) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener("keydown", handleSlashShortcut);
    return () => document.removeEventListener("keydown", handleSlashShortcut);
  }, []);

  useEffect(() => {
    if (!showUserMenu) return undefined;

    updateUserMenuPosition();
    window.addEventListener("resize", updateUserMenuPosition);
    window.addEventListener("scroll", updateUserMenuPosition, true);
    window.visualViewport?.addEventListener("resize", updateUserMenuPosition);
    window.visualViewport?.addEventListener("scroll", updateUserMenuPosition);
    return () => {
      window.removeEventListener("resize", updateUserMenuPosition);
      window.removeEventListener("scroll", updateUserMenuPosition, true);
      window.visualViewport?.removeEventListener("resize", updateUserMenuPosition);
      window.visualViewport?.removeEventListener("scroll", updateUserMenuPosition);
    };
  }, [showUserMenu, showNotifications, updateUserMenuPosition]);

  useEffect(() => {
    if (!showUserMenu) return undefined;

    const handleEscape = (event) => {
      if (event.key !== "Escape") return;
      setShowUserMenu(false);
      setShowNotifications(false);
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [showUserMenu]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInputValue(search || "");
  }, [search]);

  useEffect(() => {
    const handleClick = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const handleInput = useCallback(
    (value) => {
      setInputValue(value);
      setActiveIndex(-1);

      if (debounceRef.current) clearTimeout(debounceRef.current);

      debounceRef.current = setTimeout(() => {
        onSearchChange(value);

        if (value.trim().length >= 1 && products.length > 0) {
          const results = getSuggestions(products, value, 8);
          setSuggestions(results);
          setShowSuggestions(results.length > 0);
        } else {
          setSuggestions([]);
          setShowSuggestions(false);
        }
      }, 250);
    },
    [onSearchChange, products]
  );

  const selectSuggestion = (suggestion) => {
    const name = getLocalizedField(suggestion.product, "name") || suggestion.product.name || "";
    setInputValue(name);
    onSearchChange(name);
    setShowSuggestions(false);
    setActiveIndex(-1);
    inputRef.current?.blur();
  };

  const handleKeyDown = (e) => {
    if (!showSuggestions) {
      if (e.key === "Enter") {
        onSearchChange(inputValue);
      }
      return;
    }

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActiveIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActiveIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
        break;
      case "Enter":
        e.preventDefault();
        if (activeIndex >= 0 && suggestions[activeIndex]) {
          selectSuggestion(suggestions[activeIndex]);
        } else {
          onSearchChange(inputValue);
          setShowSuggestions(false);
        }
        break;
      case "Escape":
        setShowSuggestions(false);
        setActiveIndex(-1);
        break;
      default:
        break;
    }
  };

  const clearSearch = () => {
    setInputValue("");
    onSearchChange("");
    setSuggestions([]);
    setShowSuggestions(false);
    inputRef.current?.focus();
  };

  const toggleLanguage = () => {
    i18n.changeLanguage(i18n.language === "ar" ? "en" : "ar");
  };

  const handleMenuNav = (e, page) => {
    e.currentTarget.blur();
    setShowUserMenu(false);
    setShowNotifications(false);
    navigate(page);
  };

  const handleInstallClick = async () => {
    setShowUserMenu(false);
    if (canPrompt) {
      await promptInstall();
    } else if (onShowInstallGuide) {
      onShowInstallGuide();
    }
  };

  const renderUnifiedMenu = () => (
    <div className="position-relative" ref={userDropdownRef}>
      <button
        type="button"
        ref={userMenuButtonRef}
        className={`btn ${user ? "btn-outline-primary-custom" : "btn-primary-custom"} auth-button d-flex align-items-center gap-2 rounded-pill px-3 position-relative`}
        aria-label={t("navbar.account_menu")}
        aria-haspopup="menu"
        aria-expanded={showUserMenu}
        onClick={() => {
          updateUserMenuPosition();
          setShowUserMenu((prev) => !prev);
        }}
      >
        {user ? (
          <>
            {user.photoURL ? (
              <img src={user.photoURL} alt="User" width="24" height="24" className="rounded-circle" />
            ) : (
              <i className="bi bi-person-circle fs-5"></i>
            )}
            <span className="d-none d-md-inline">{dbUser?.name || user.displayName || "User"}</span>
            {isAdmin && (
              <span className="admin-access-badge d-none d-lg-inline-flex">
                <i className="bi bi-shield-check"></i>
                Admin
              </span>
            )}
          </>
        ) : (
          <>
            <i className="bi bi-list fs-5" aria-hidden="true"></i>
            <span className="d-none d-md-inline">{isArabic ? "القائمة" : "Menu"}</span>
          </>
        )}

        {notificationCount > 0 && (
          <span
            className="position-absolute top-0 start-100 translate-middle p-1 bg-danger border border-light rounded-circle"
            aria-hidden="true"
          ></span>
        )}
      </button>

      {showUserMenu &&
        createPortal(
          <div className="navbar-user-menu-layer">
            <div
              ref={setUserMenuNode}
              className="navbar-user-menu"
              role="menu"
              aria-label={t("navbar.account_menu")}
              style={{
                top: `${userMenuPosition.top}px`,
                left: `${userMenuPosition.left}px`,
                minWidth: "260px",
                maxWidth: "calc(100vw - 24px)",
                maxHeight: "calc(100vh - 96px)",
                overflowY: "auto",
              }}
            >
              {!user && (
                <div className="px-3 py-2">
                  <button
                    type="button"
                    className="btn btn-primary-custom w-100 rounded-pill d-flex align-items-center justify-content-center gap-2 fw-semibold"
                    onClick={() => {
                      setShowUserMenu(false);
                      loginWithGoogle();
                    }}
                  >
                    <i className="bi bi-google" aria-hidden="true"></i>
                    <span>{t("navbar.sign_in")}</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                className={getMenuItemClassName("home")}
                role="menuitem"
                aria-current={activeRoute === "home" ? "page" : undefined}
                onClick={(e) => handleMenuNav(e, "home")}
              >
                <span className="d-flex align-items-center gap-2">
                  <i className="bi bi-house"></i>
                  {t("navbar.home")}
                </span>
              </button>

              <button
                type="button"
                className={getMenuItemClassName("orders")}
                role="menuitem"
                aria-current={activeRoute === "orders" ? "page" : undefined}
                onClick={(e) => handleMenuNav(e, "orders")}
              >
                <span className="d-flex align-items-center gap-2">
                  <i className="bi bi-box-seam"></i>
                  {t("navbar.my_orders")}
                </span>
              </button>

              <button
                type="button"
                className={getMenuItemClassName("wishlist")}
                role="menuitem"
                aria-current={activeRoute === "wishlist" ? "page" : undefined}
                onClick={(e) => handleMenuNav(e, "wishlist")}
              >
                <span className="d-flex align-items-center gap-2">
                  <i className="bi bi-heart"></i>
                  {t("navbar.wishlist")}
                </span>
                {wishlistCount > 0 && (
                  <span className="badge bg-danger rounded-pill">{wishlistCount}</span>
                )}
              </button>

              {user && (
                <button
                  type="button"
                  className={getMenuItemClassName("profile")}
                  role="menuitem"
                  aria-current={activeRoute === "profile" ? "page" : undefined}
                  onClick={(e) => handleMenuNav(e, "profile")}
                >
                  <span className="d-flex align-items-center gap-2">
                    <i className="bi bi-person"></i>
                    {t("navbar.profile")}
                  </span>
                </button>
              )}

              <button
                type="button"
                className="dropdown-item d-flex align-items-center justify-content-between"
                role="menuitem"
                aria-expanded={showNotifications}
                onClick={() => setShowNotifications((prev) => !prev)}
              >
                <span className="d-flex align-items-center gap-2">
                  <i className="bi bi-bell"></i>
                  {t("notifications.title")}
                </span>
                <span className="d-flex align-items-center gap-1">
                  {notificationCount > 0 && (
                    <span className="badge bg-primary-custom rounded-pill">{notificationCount}</span>
                  )}
                  <i className={`bi bi-chevron-${showNotifications ? "up" : "down"} small`}></i>
                </span>
              </button>

              {showNotifications && (
                <div className="notif-drawer-box small">
                  {!user ? (
                    <div className="notif-empty-state">
                      <span className="notif-empty-icon">
                        <i className="bi bi-bell-fill"></i>
                      </span>
                      <div className="text-muted-custom">{t("notifications.sign_in_prompt")}</div>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary-custom rounded-pill px-3 mt-1"
                        onClick={() => {
                          setShowUserMenu(false);
                          loginWithGoogle();
                        }}
                      >
                        <i className="bi bi-google me-1"></i>
                        {t("navbar.sign_in")}
                      </button>
                    </div>
                  ) : notifications.length === 0 ? (
                    <div className="notif-empty-state">
                      <span className="notif-empty-icon">
                        <i className="bi bi-check2-circle"></i>
                      </span>
                      <div className="text-muted-custom">{t("notifications.empty")}</div>
                    </div>
                  ) : (
                    <>
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <span className="fw-semibold text-muted-custom" style={{ fontSize: "0.75rem" }}>
                          {t("notifications.title")} ({notifications.length})
                        </span>
                        {notificationCount > 0 && onMarkAllNotificationsRead && (
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 text-primary-custom text-decoration-none fw-semibold"
                            style={{ fontSize: "0.75rem" }}
                            onClick={() => onMarkAllNotificationsRead()}
                          >
                            {t("notifications.mark_all_read")}
                          </button>
                        )}
                      </div>

                      <div className="d-flex flex-column gap-2">
                        {notifications.slice(0, 4).map((notif) => (
                          <button
                            key={notif.id}
                            type="button"
                            className={`notif-card ${!notif.read ? "unread" : ""}`}
                            onClick={() => {
                              if (!notif.read && onMarkNotificationRead) {
                                onMarkNotificationRead(notif.id);
                              }
                              setShowUserMenu(false);
                              setShowNotifications(false);
                              navigate("orders");
                            }}
                          >
                            <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
                              <span className="fw-semibold text-truncate">{notif.title}</span>
                              {!notif.read && <span className="notif-unread-dot" aria-hidden="true"></span>}
                            </div>
                            <div className="text-muted-custom" style={{ fontSize: "0.78rem" }}>
                              {notif.message}
                            </div>
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        className="btn btn-link btn-sm w-100 text-primary-custom text-decoration-none fw-semibold mt-2 pt-2 border-top"
                        onClick={() => {
                          setShowUserMenu(false);
                          setShowNotifications(false);
                          navigate("orders");
                        }}
                      >
                        {t("notifications.view_orders")}
                        <i className="bi bi-arrow-right ms-1 rtl-flip"></i>
                      </button>
                    </>
                  )}
                </div>
              )}

              {isAdmin && (
                <>
                  <hr className="dropdown-divider" />
                  <button
                    type="button"
                    className={getMenuItemClassName("admin", "admin-item")}
                    role="menuitem"
                    aria-current={activeRoute === "admin" ? "page" : undefined}
                    onClick={(e) => handleMenuNav(e, "admin")}
                  >
                    <span className="d-flex align-items-center gap-2">
                      <i className="bi bi-speedometer2"></i>
                      {t("navbar.admin_panel")}
                    </span>
                  </button>
                </>
              )}

              <hr className="dropdown-divider" />

              <button
                type="button"
                className="dropdown-item d-flex align-items-center justify-content-between"
                role="menuitem"
                onClick={toggleTheme}
              >
                <span className="d-flex align-items-center gap-2">
                  <i className={`bi ${theme === "dark" ? "bi-sun" : "bi-moon"}`}></i>
                  {theme === "dark"
                    ? isArabic ? "الوضع النهاري" : "Light Mode"
                    : isArabic ? "الوضع الليلي" : "Dark Mode"}
                </span>
              </button>

              <button
                type="button"
                className="dropdown-item d-flex align-items-center justify-content-between"
                role="menuitem"
                onClick={toggleLanguage}
              >
                <span className="d-flex align-items-center gap-2">
                  <i className="bi bi-translate"></i>
                  {isArabic ? "اللغة" : "Language"}
                </span>
                <span className="fw-bold small text-primary-custom">{languageLabel}</span>
              </button>

              {!isInstalled && (canPrompt || isIos) && (
                <button
                  type="button"
                  className="dropdown-item d-flex align-items-center gap-2"
                  role="menuitem"
                  onClick={handleInstallClick}
                >
                  <i className="bi bi-phone"></i>
                  <span>{t("footer.install_app")}</span>
                </button>
              )}

              {user && (
                <>
                  <hr className="dropdown-divider" />
                  <button
                    type="button"
                    className="dropdown-item logout-item d-flex align-items-center gap-2"
                    role="menuitem"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setShowUserMenu(false);
                      logout();
                      navigate("home");
                    }}
                  >
                    <i className="bi bi-box-arrow-right"></i>
                    {t("navbar.logout")}
                  </button>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );

  const renderSearchField = () => (
    <>
      <i className="bi bi-search search-icon" aria-hidden="true"></i>
      <input
        ref={inputRef}
        type="search"
        className="search-input search-input-enhanced"
        placeholder={searchPlaceholder}
        aria-label={searchPlaceholder}
        aria-expanded={showSuggestions}
        aria-controls="product-search-suggestions"
        autoComplete="off"
        value={inputValue}
        onChange={(e) => handleInput(e.target.value)}
        onFocus={() => {
          if (suggestions.length > 0) setShowSuggestions(true);
        }}
        onKeyDown={handleKeyDown}
      />
      {inputValue && (
        <button
          type="button"
          className="search-clear-btn"
          onClick={clearSearch}
          aria-label={t("navbar.clear_search")}
        >
          <i className="bi bi-x" aria-hidden="true"></i>
        </button>
      )}

      {showSuggestions && suggestions.length > 0 && (
        <div id="product-search-suggestions" className="search-suggestions" role="listbox">
          {suggestions.map((item, idx) => (
            <button
              type="button"
              key={item.product.id}
              className={`suggestion-item ${idx === activeIndex ? "active" : ""}`}
              role="option"
              aria-selected={idx === activeIndex}
              onClick={() => selectSuggestion(item)}
              onMouseEnter={() => setActiveIndex(idx)}
            >
              {item.product.image && (
                <img src={item.product.image} alt="" className="suggestion-img" />
              )}
              <div className="suggestion-info">
                <span className="suggestion-name">
                  {item.highlightedName.before}
                  <strong className="suggestion-match">{item.highlightedName.match}</strong>
                  {item.highlightedName.after}
                </span>
                {getLocalizedField(item.product, "category") && (
                  <span className="suggestion-category">
                    {getLocalizedField(item.product, "category")}
                  </span>
                )}
              </div>
              <span className="suggestion-price">
                {t("navbar.currency")} {formatPrice(getEffectivePrice(item.product), i18n.language)}
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  );

  return (
    <>
      <nav className="navbar navbar-custom py-3" aria-label="Primary navigation">
        <div className="container navbar-shell">
          <div className="navbar-header-row">
            <a
              className="navbar-brand d-flex align-items-center fw-bold fs-4"
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate("home");
              }}
            >
              <span className="me-2 d-inline-flex align-items-center">
                <BrandLogo type={brand?.logoType} customUrl={brand?.logoUrl} size={34} />
              </span>
              <span className="navbar-brand-name">
                {brandFirst}
                <span className="text-primary-custom">{brandSecond}</span>
              </span>
            </a>

            <div className="navbar-header-actions">
              {isMobile && activeRoute === "home" && (
                <button
                  type="button"
                  className="cart-btn-nav"
                  onClick={onToggleFilters}
                  aria-label={t("navbar.filters")}
                  title={t("navbar.filters")}
                >
                  <i className="bi bi-funnel fs-5" aria-hidden="true"></i>
                </button>
              )}

              <button
                type="button"
                className="cart-btn-nav"
                onClick={() => navigate("cart")}
                aria-label={`${t("navbar.cart")} (${cartCount})`}
              >
                <i className="bi bi-bag fs-5" aria-hidden="true"></i>
                {cartCount > 0 && (
                  <span className={`cart-badge ${cartPulse ? "pulse-anim" : ""}`}>{cartCount}</span>
                )}
              </button>

              {renderUnifiedMenu()}
            </div>
          </div>

          <div className="search-wrapper navbar-search navbar-search-row" ref={wrapperRef}>
            {renderSearchField()}
          </div>
        </div>
      </nav>

      {liveToast &&
        createPortal(
          <div
            className="live-order-toast"
            role="status"
            aria-live="polite"
            onClick={() => {
              if (!liveToast.read && onMarkNotificationRead) {
                onMarkNotificationRead(liveToast.id);
              }
              setLiveToast(null);
              navigate("orders");
            }}
          >
            <span className="live-order-toast-icon" aria-hidden="true">
              <i className="bi bi-bell-fill"></i>
            </span>
            <div className="flex-grow-1 min-w-0">
              <div className="fw-bold small text-truncate">{liveToast.title}</div>
              <div className="text-muted-custom small">{liveToast.message}</div>
            </div>
            <button
              type="button"
              className="btn btn-link btn-sm p-0 text-muted-custom"
              aria-label={t("common.close")}
              onClick={(e) => {
                e.stopPropagation();
                setLiveToast(null);
              }}
            >
              <i className="bi bi-x-lg"></i>
            </button>
          </div>,
          document.body
        )}
    </>
  );
}

export default Navbar;
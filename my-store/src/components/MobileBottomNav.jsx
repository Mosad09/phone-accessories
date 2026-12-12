import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";

export default function MobileBottomNav({ cartCount = 0, wishlistCount = 0, user = null }) {
  const { pathname } = useLocation();
  const { i18n } = useTranslation();
  const isAr = i18n.language?.startsWith("ar");

  const items = [
    {
      to: "/",
      icon: pathname === "/" ? "bi-house-door-fill" : "bi-house-door",
      label: isAr ? "الرئيسية" : "Home",
      active: pathname === "/",
    },
    {
      to: "/cart",
      icon: pathname === "/cart" ? "bi-bag-fill" : "bi-bag",
      label: isAr ? "السلة" : "Cart",
      active: pathname === "/cart",
      badge: cartCount,
    },
    {
      to: "/wishlist",
      icon: pathname === "/wishlist" ? "bi-heart-fill" : "bi-heart",
      label: isAr ? "المفضلة" : "Saved",
      active: pathname === "/wishlist",
      badge: wishlistCount,
    },
    {
      to: "/orders",
      icon: pathname === "/orders" ? "bi-box-seam-fill" : "bi-box-seam",
      label: isAr ? "طلباتي" : "Orders",
      active: pathname === "/orders",
    },
    {
      to: "/profile",
      icon: pathname === "/profile" ? "bi-person-fill" : "bi-person",
      label: isAr ? (user ? "حسابي" : "دخول") : (user ? "Account" : "Sign In"),
      active: pathname === "/profile",
    },
  ];

  return (
    <nav className="mobile-bottom-nav" aria-label={isAr ? "التنقل السريع" : "Mobile Navigation"}>
      {items.map((item) => (
        <Link
          key={item.to}
          to={item.to}
          className={`mobile-bottom-nav__item ${item.active ? "is-active" : ""}`}
        >
          <span className="mobile-bottom-nav__icon-wrap">
            <i className={`bi ${item.icon}`} aria-hidden="true" />
            {item.badge > 0 && (
              <span className="mobile-bottom-nav__badge tabular-nums">
                {item.badge > 99 ? "99+" : item.badge}
              </span>
            )}
          </span>
          <span className="mobile-bottom-nav__label">{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}

import { useEffect, useRef, useState } from "react";
import "./AppHeader.css";

/**
 * Blue header shared by the mobile home page and the desktop sidebar:
 * brand row, "Hai, <nama>!" greeting and the coin button that opens the add-group menu.
 */
export default function AppHeader({
  name,
  groupCount,
  onHome,
  onProfile,
  onJoin,
  onNew,
  unread = 0,
  onNotifications,
}: {
  name: string;
  groupCount: number;
  onHome?: () => void;
  onProfile: () => void;
  onJoin: () => void;
  onNew: () => void;
  unread?: number;
  onNotifications?: () => void;
}) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "?";

  useEffect(() => {
    if (!isMenuOpen) return;
    function closeOnOutsideClick(event: MouseEvent) {
      if (!headerRef.current?.contains(event.target as Node)) setIsMenuOpen(false);
    }
    document.addEventListener("click", closeOnOutsideClick);
    return () => document.removeEventListener("click", closeOnOutsideClick);
  }, [isMenuOpen]);

  const brand = (
    <>
      <img src="/assets/brand/logo.svg" alt="" />
      <span>PatunganKu</span>
    </>
  );

  function choose(action: () => void) {
    setIsMenuOpen(false);
    action();
  }

  return (
    <header className="app-header" ref={headerRef}>
      <div className="app-header__top">
        {onHome ? (
          <button className="app-header__brand" type="button" onClick={onHome}>
            {brand}
          </button>
        ) : (
          <div className="app-header__brand">{brand}</div>
        )}
        {onNotifications && (
          <button
            className="app-header__bell"
            type="button"
            aria-label={unread > 0 ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi"}
            onClick={onNotifications}
          >
            <img className="app-header__bell-icon" src="/assets/icons/notifikasi.png" alt="" />
            {unread > 0 && <b>{unread > 99 ? "99+" : unread}</b>}
          </button>
        )}
        <button
          className="app-header__profile"
          type="button"
          aria-label={`Buka profil ${name}`}
          onClick={onProfile}
        >
          {initials}
        </button>
      </div>

      <div className="app-header__greeting">
        <div className="app-header__intro">
          <h1>Hai, {name}!</h1>
          <p>{groupCount} grup aktif</p>
        </div>
        <button
          className="app-header__add"
          type="button"
          aria-label="Tambah atau gabung grup"
          aria-expanded={isMenuOpen}
          onClick={() => setIsMenuOpen((open) => !open)}
        >
          <img src="/assets/brand/plus-button.svg" alt="" />
        </button>
      </div>

      <div className={`add-menu ${isMenuOpen ? "is-open" : ""}`}>
        <button type="button" onClick={() => choose(onJoin)}>
          Gabung ke grup
        </button>
        <button type="button" onClick={() => choose(onNew)}>
          Buat grup baru
        </button>
      </div>
    </header>
  );
}

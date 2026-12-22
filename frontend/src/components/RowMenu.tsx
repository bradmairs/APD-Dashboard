import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icons";
import { useMenuKeys } from "../useMenuKeys";

export interface RowMenuItem {
  label: string;
  icon: string;
  onClick: () => void;
  danger?: boolean;
}

interface Props {
  label: string;
  items: RowMenuItem[];
  // A button with words on it, in place of the ⋯.
  button?: { text: string; className: string; title: string; disabled: boolean };
}

// A row's ⋯ button and its menu of actions. The button is faint until the
// row is hovered (rows carry the "group" class) or the button is focused.
export default function RowMenu({ label, items, button }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useMenuKeys(menuRef, open);

  useLayoutEffect(() => {
    if (!open) return;
    const r = buttonRef.current!.getBoundingClientRect();
    setPos({ top: r.bottom + 4, left: Math.max(8, r.right - 176) });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !buttonRef.current?.contains(t)) setOpen(false);
    };
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    // Only once the button has moved: a scroll that ended just before the
    // click is still reported after it.
    const top = buttonRef.current!.getBoundingClientRect().top;
    const onScroll = () => {
      if (Math.abs((buttonRef.current?.getBoundingClientRect().top ?? Infinity) - top) > 4) close();
    };
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={button?.title ?? "Actions"}
        disabled={button?.disabled}
        className={button?.className ?? "icon-btn opacity-60 group-hover:opacity-100 focus:opacity-100"}
      >
        {button ? button.text : <Icon name="more" className="w-5 h-5" />}
      </button>
      {open &&
        createPortal(
          <div ref={menuRef} role="menu" style={{ top: pos.top, left: pos.left }} className="menu-panel fixed z-[60] w-44">
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.onClick();
                }}
                className={`menu-item ${item.danger ? "!text-red-600 dark:!text-red-400" : ""}`}
              >
                <Icon name={item.icon} className="w-4 h-4 opacity-70" />
                {item.label}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}

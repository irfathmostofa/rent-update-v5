import { useEffect } from "react";
import { X } from "lucide-react";

/**
 * Reusable modal shell used across pages for "view details" and "add/edit" forms.
 *
 * Props:
 * - open: boolean
 * - onClose: () => void
 * - title: string
 * - subtitle?: string
 * - size?: "sm" | "md" | "lg"  (default "md")
 * - footer?: ReactNode  (rendered pinned to the bottom of the modal)
 * - children: modal body content
 */
export default function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = "md",
  footer,
  children,
}) {
  // Close on Escape + lock background scroll while a modal is open
  useEffect(() => {
    if (!open) return;

    function handleKey(e) {
      if (e.key === "Escape") onClose?.();
    }
    document.addEventListener("keydown", handleKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="ui-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className={`ui-modal ui-modal-${size}`}
        role="dialog"
        aria-modal="true"
      >
        <div className="ui-modal-header">
          <div>
            <h3 className="ui-modal-title">{title}</h3>
            {subtitle && <p className="ui-modal-subtitle">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="ui-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="ui-modal-body">{children}</div>

        {footer && <div className="ui-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

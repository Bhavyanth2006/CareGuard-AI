import React from 'react'

export default function ToastContainer({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null

  return (
    <div className="toast-container" aria-live="polite" aria-atomic="true">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast-item toast-${toast.type || 'info'}`}
        >
          <div>
            {toast.title && <div className="toast-title">{toast.title}</div>}
            <div className="toast-msg">{toast.message}</div>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            style={{ fontSize: 15 }}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  )
}

// ============================================
// Toast Utilities - Wrapper around react-hot-toast
// ============================================

import toast from "react-hot-toast";

export type ToastType = "success" | "error" | "warning" | "info";

/**
 * Show a toast notification
 */
export const showToast = (
  type: ToastType,
  message: string,
  duration?: number
): string => {
  const options = {
    duration: duration ?? 4000,
  };

  switch (type) {
    case "success":
      return toast.success(message, options);
    case "error":
      return toast.error(message, options);
    case "warning":
      return toast(message, { ...options, icon: "⚠️" });
    case "info":
      return toast(message, { ...options, icon: "ℹ️" });
    default:
      return toast(message, options);
  }
};

/**
 * Show a success toast
 */
export const toastSuccess = (message: string, duration?: number): string => {
  return toast.success(message, { duration: duration ?? 4000 });
};

/**
 * Show an error toast
 */
export const toastError = (message: string, duration?: number): string => {
  return toast.error(message, { duration: duration ?? 5000 });
};

/**
 * Show a warning toast
 */
export const toastWarning = (message: string, duration?: number): string => {
  return toast(message, { duration: duration ?? 4000, icon: "⚠️" });
};

/**
 * Show an info toast
 */
export const toastInfo = (message: string, duration?: number): string => {
  return toast(message, { duration: duration ?? 4000, icon: "ℹ️" });
};

/**
 * Show a loading toast that doesn't auto-dismiss
 * Returns the toast ID for manual dismissal
 */
export const toastLoading = (message: string = "Loading..."): string => {
  return toast.loading(message);
};

/**
 * Dismiss a toast by ID
 */
export const toastDismiss = (id?: string): void => {
  toast.dismiss(id);
};

/**
 * Dismiss all toasts
 */
export const toastDismissAll = (): void => {
  toast.dismiss();
};

/**
 * Promise-based toast - shows loading, then success or error
 */
export const toastPromise = <T,>(
  promise: Promise<T>,
  messages: {
    loading: string;
    success: string;
    error: string;
  }
): Promise<T> => {
  return toast.promise(promise, messages);
};

type ToastFn = (title: string, description?: string) => void
export function useToast(): { success: ToastFn; error: ToastFn; info: ToastFn; warning: ToastFn }

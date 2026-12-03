import { api } from "./client";
import type { PaymentMethod, PaymentMethodKind } from "@/types/api";

export const listPaymentMethods = () => api.get<PaymentMethod[]>("/me/payment-methods");

export const createPaymentMethod = (
  input: { kind: PaymentMethodKind; provider: string; accountNo: string; accountName: string },
  idempotencyKey?: string,
) => api.post<PaymentMethod>("/me/payment-methods", input, { idempotencyKey });
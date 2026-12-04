export type AuthScreen = "start" | "register" | "login";
export type Route = "auth" | "home" | "join" | "new" | "group" | "upload" | "review" | "history" | "transaction" | "payment" | "profile" | "notifications";
export type PushDirection = "none" | "up" | "down" | "left" | "right";
export type GroupTab = "anggota" | "transaksi" | "saldo" | "tugas";
export type GroupRole = "OWNER" | "ADMIN" | "MEMBER";

export type GroupMember = {
  id: string;
  name: string;
  code: string;
  role: GroupRole;
};

export type Group = {
  id: number;
  name: string;
  members: string;
  memberList: GroupMember[];
  balance: number;
  role: GroupRole;
  pendingTasks: number;
  createdMonth: number;
};

export type Transaction = {
  id: number;
  groupId?: number;
  payerId?: number;
  payerName?: string;
  hasReceipt?: boolean;
  createdAt?: string;
  name: string;
  detail: string;
  amount: number;
  status: string;
  month: string;
  items: TransactionItem[];
  splits: TransactionSplit[];
};

export type TransactionItem = {
  id: number;
  quantity: string;
  name: string;
  price: number;
};

export type TransactionSplit = {
  userId?: number;
  memberName: string;
  amount: number;
};

export type TransactionComplaint = {
  id: number;
  groupId: number;
  transactionId: number;
  description: string;
  submittedBy: string;
  submittedById?: number;
  canDecide?: boolean;
  blockedReason?: string | null;
  decisionNote?: string | null;
  status: "pending" | "accepted" | "rejected";
  resolvedBy?: string;
  resolvedByRole?: GroupRole;
  createdAt?: string;
};

export type ReceiptSubmission = {
  id: number; // id persetujuan (approval) di backend
  transactionId?: number;
  canVote?: boolean;
  groupId: number;
  name: string;
  amount: number;
  memberNames: string[];
  splits: TransactionSplit[];
  imageUrl: string | null;
  submittedBy: string;
  submittedById?: number;
  verificationFailed: boolean;
  createdAt?: string;
  status: "pending" | "approved" | "rejected";
  resolvedBy?: string;
  resolvedByRole?: GroupRole;
};

export type PaymentDraft = {
  amount: number;
  recipientName: string;
  method: string;
  receiverId?: number;
  methodType?: "BANK" | "EWALLET" | "CASH";
  methodId?: number;
};

// Hasil unggah dan verifikasi struk, dibawa ke layar periksa sebelum dikirim.
export type ReceiptDraft = {
  transactionId: number;
  total: number | null;
  merchant: string | null;
  failed: boolean;
  reasonText: string | null;
  items: { quantity: string; name: string; price: number }[];
};

export type ReviewPayload = {
  name: string;
  amount: number;
  mode: "EQUAL_ALL" | "CUSTOM";
  participants?: { userId: number; amount: number }[];
  items: { name: string; qty: number; subtotal: number }[];
};

export type PaymentSubmission = PaymentDraft & {
  id: number;
  groupId: number;
  submittedBy: string;
  senderId?: number;
  receiverId?: number;
  rejectReason?: string | null;
  createdAt?: string;
  imageUrl: string | null;
  status: "pending" | "confirmed" | "rejected";
  resolvedBy?: string;
  resolvedByRole?: GroupRole;
};

export type PaymentRecipient = {
  id: string;
  name: string;
  initials: string;
  debt: number;
  provider: string;
  account: string;
  type: string;
  phone: string;
};

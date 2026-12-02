export type AuthScreen = "start" | "register" | "login";
export type Route = "auth" | "home" | "join" | "new" | "group" | "upload" | "review" | "history" | "transaction" | "payment" | "profile";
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
  memberName: string;
  amount: number;
};

export type TransactionComplaint = {
  id: number;
  groupId: number;
  transactionId: number;
  description: string;
  submittedBy: string;
  status: "pending" | "accepted" | "rejected";
  resolvedBy?: string;
  resolvedByRole?: GroupRole;
};

export type ReceiptSubmission = {
  id: number;
  groupId: number;
  name: string;
  amount: number;
  memberNames: string[];
  splits: TransactionSplit[];
  imageUrl: string | null;
  submittedBy: string;
  verificationFailed: boolean;
  status: "pending" | "approved" | "rejected";
  resolvedBy?: string;
  resolvedByRole?: GroupRole;
};

export type PaymentDraft = {
  amount: number;
  recipientName: string;
  method: string;
};

export type PaymentSubmission = PaymentDraft & {
  id: number;
  groupId: number;
  submittedBy: string;
  imageUrl: string;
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

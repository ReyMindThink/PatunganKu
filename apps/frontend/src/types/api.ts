import type { GroupRole } from "./index";

export type { GroupRole };

// --- auth ---
export type ApiUser = {
  id: number;
  name: string;
  email: string;
  notifyByEmail?: boolean;
  createdAt?: string;
};

export type AuthResult = {
  user: ApiUser;
  accessToken: string;
  refreshToken: string | null;
  refreshMode: "NONE" | "BODY";
  expiresIn: number; // detik
};

// --- enum (huruf besar, persis seperti dari backend) ---
export type TransactionStatus =
  | "DRAFT"
  | "PENDING_APPROVAL"
  | "ACTIVE"
  | "REJECTED"
  | "EXPIRED"
  | "WITHDRAWN"
  | "TAKEN_DOWN";
export type SplitMode = "EQUAL_ALL" | "CUSTOM";
export type PaymentStatus = "PENDING" | "CONFIRMED" | "REJECTED" | "CANCELLED";
export type ComplaintStatus = "OPEN" | "ACCEPTED" | "REJECTED";
export type ApprovalVote = "APPROVE" | "REJECT";
export type PaymentMethodKind = "BANK" | "EWALLET" | "CASH";

export type NotificationType =
  | "APPROVAL_REQUEST"
  | "APPROVAL_DECIDED"
  | "TRANSACTION_ACTIVE"
  | "TRANSACTION_TAKEN_DOWN"
  | "TRANSACTION_REVISED"
  | "PAYMENT_REQUEST"
  | "PAYMENT_DECIDED"
  | "COMPLAINT_FILED"
  | "COMPLAINT_DECIDED"
  | "MEMBER_JOINED"
  | "MEMBER_LEFT"
  | "MEMBERSHIP_CHANGED"
  | "GROUP_UPDATED";

// --- bentuk yang sudah tertulis di panduan ---
export type GroupTasks = {
  myRole: GroupRole;
  isAdmin: boolean;
  approvalsToVote: number;
  transactionsAwaitingAdmin: number;
  complaintsOpen: number;
  incomingPayments: { pending: number; total: number };
  myBalance: number;
};

export type ReceiptItem = {
  name: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
};

export type ReceiptItems = {
  source: "PAYER" | "AI";
  version: number;
  savedAt: string;
  items: ReceiptItem[];
  itemsTotal: number;
  amount: number;
  difference: number; // harus 0 sebelum transaksi bisa dikirim
};

export type UserRef = { id: number; name: string };

export type GroupDebts = {
  members: BalanceRow[];
  myDebts: { party: { id: number; name: string }; amount: number }[];
  myReceivables: { party: { id: number; name: string }; amount: number }[];
  myBalance: number;
};
export type PaymentMethod = {
  id: number;
  kind: PaymentMethodKind;
  provider: string | null;
  accountName: string | null;
  accountNo: string | null;
  isActive: boolean;
};

export type GroupSummary = {
  id: number;
  name: string;
  membership: string;
  myRole: GroupRole;
  memberCount: number;
  balance: number;
  pendingJoinRequests: number;
};

export type GroupCreated = {
  id: number;
  name: string;
  code: string;
  codeHidden: boolean;
  joinRequiresApproval: boolean;
  myRole: GroupRole;
  membership: string;
  memberCount: number;
  memberLimit: number;
  hasPhoto: boolean;
  createdAt: string;
};

export type JoinResult = {
  outcome: string; // "JOINED" bila langsung aktif
  group: { id: number; name: string };
  requestId: number | null;
};

// --- detail grup (diamati dari respons asli, 3 Des 2026) ---
export type GroupDetail = GroupCreated; // GET /groups/:id bentuknya sama

export type GroupMemberRow = {
  user: UserRef;
  role: GroupRole;
  joinedAt: string;
};

// owes dan owed bernilai null untuk anggota lain (utang privat).
// null artinya tidak boleh tahu, bukan 0.
export type BalanceRow = {
  party: { kind: string; id: number; name: string; membership: string };
  owes: number | null;
  owed: number | null;
  balance: number;
};

export type GroupBalances = { members: BalanceRow[] };

import type {
  Group,
  GroupMember,
  PaymentRecipient,
  PaymentSubmission,
  ReceiptSubmission,
  Transaction,
  TransactionComplaint,
} from "@/types";

export const currentUser = { id: "aqidatul", name: "Aqidatul Izzah" };

function makeMember(id: string, name: string, code: string, role: GroupMember["role"] = "MEMBER") {
  return { id, name, code, role };
}

export const initialGroups: Group[] = [
  {
    id: 1,
    name: "Trip Jogja - Solo",
    members: "Aqidatul, Bintang, Rasyid",
    memberList: [
      makeMember(currentUser.id, currentUser.name, "A1", "OWNER"),
      makeMember("bintang", "Bintang Khalifa", "B1"),
      makeMember("rasyid", "Rasyid Rayhan", "R1"),
    ],
    balance: 200000,
    role: "OWNER",
    pendingTasks: 3,
    createdMonth: 10,
  },
  {
    id: 2,
    name: "Anak Kos Pogung",
    members: "Aqidatul, Nisa, Fajar, Dimas",
    memberList: [
      makeMember(currentUser.id, currentUser.name, "A1", "ADMIN"),
      makeMember("nisa", "Nisa", "N1"),
      makeMember("fajar", "Fajar", "F1"),
      makeMember("dimas", "Dimas", "D1"),
    ],
    balance: -75000,
    role: "ADMIN",
    pendingTasks: 1,
    createdMonth: 8,
  },
  {
    id: 3,
    name: "KKN Sumberarum",
    members: "12 anggota",
    memberList: [
      makeMember(currentUser.id, currentUser.name, "A1"),
      ...Array.from({ length: 11 }, (_, index) =>
        makeMember(`member-${index + 2}`, `Anggota ${index + 2}`, `A${index + 2}`),
      ),
    ],
    balance: 0,
    role: "MEMBER",
    pendingTasks: 1,
    createdMonth: 6,
  },
  {
    id: 4,
    name: "Makan Jumat",
    members: "Aqidatul, Bintang, Rasyid",
    memberList: [
      makeMember(currentUser.id, currentUser.name, "A1"),
      makeMember("bintang", "Bintang Khalifa", "B1"),
      makeMember("rasyid", "Rasyid Rayhan", "R1"),
    ],
    balance: 48000,
    role: "MEMBER",
    pendingTasks: 0,
    createdMonth: 11,
  },
];

export const paymentRecipients: PaymentRecipient[] = [
  { id: "bintang", name: "Bintang Khalifa", initials: "BI", debt: 100000, provider: "Bank Central Asia", account: "1234562198", type: "Bank", phone: "" },
  { id: "rasyid", name: "Rasyid Rayhan", initials: "RR", debt: 50000, provider: "GoPay", account: "0812 3456 7890", type: "E-Wallet", phone: "0812 3456 7890" },
];

const transactionMembers = ["Aqidatul Izzah", "Bintang Khalifa", "Rasyid Rayhan"];

export const initialPaymentSubmissions: PaymentSubmission[] = [
  {
    id: 1001,
    groupId: 1,
    amount: 50000,
    recipientName: currentUser.name,
    method: "Transfer bank",
    submittedBy: "Rasyid Rayhan",
    imageUrl: "/assets/images/receipt-photo.png",
    status: "pending",
  },
  {
    id: 1002,
    groupId: 3,
    amount: 50000,
    recipientName: currentUser.name,
    method: "Transfer bank",
    submittedBy: "Anggota 2",
    imageUrl: "/assets/images/receipt-photo.png",
    status: "pending",
  },
  {
    id: 1003,
    groupId: 1,
    amount: 101333,
    recipientName: "Bintang Khalifa",
    method: "Transfer bank",
    submittedBy: currentUser.name,
    imageUrl: "/assets/images/receipt-photo.png",
    status: "confirmed",
    resolvedBy: "Bintang Khalifa",
    resolvedByRole: "MEMBER",
  },
  {
    id: 1004,
    groupId: 1,
    amount: 50000,
    recipientName: currentUser.name,
    method: "GoPay",
    submittedBy: "Bintang Khalifa",
    imageUrl: "/assets/images/receipt-photo.png",
    status: "rejected",
    resolvedBy: currentUser.name,
    resolvedByRole: "OWNER",
  },
];

export const initialReceiptSubmissions: ReceiptSubmission[] = [
  {
    id: 1005,
    groupId: 1,
    name: "Belanja Bahan",
    amount: 456000,
    memberNames: transactionMembers,
    splits: transactionMembers.map((memberName) => ({ memberName, amount: 152000 })),
    imageUrl: "/assets/images/receipt-photo.png",
    submittedBy: "Bintang Khalifa",
    verificationFailed: false,
    status: "pending",
  },
  {
    id: 1006,
    groupId: 1,
    name: "Makan Siang",
    amount: 126000,
    memberNames: ["Aqidatul Izzah", "Rasyid Rayhan"],
    splits: [
      { memberName: "Aqidatul Izzah", amount: 63000 },
      { memberName: "Rasyid Rayhan", amount: 63000 },
    ],
    imageUrl: "/assets/images/receipt-photo.png",
    submittedBy: "Rasyid Rayhan",
    verificationFailed: true,
    status: "approved",
    resolvedBy: currentUser.name,
    resolvedByRole: "OWNER",
  },
  {
    id: 1007,
    groupId: 1,
    name: "Makan Malam",
    amount: 240000,
    memberNames: transactionMembers,
    splits: transactionMembers.map((memberName) => ({ memberName, amount: 80000 })),
    imageUrl: "/assets/images/receipt-photo.png",
    submittedBy: "Bintang Khalifa",
    verificationFailed: false,
    status: "rejected",
    resolvedBy: currentUser.name,
    resolvedByRole: "OWNER",
  },
];

export const initialTransactionComplaints: TransactionComplaint[] = [
  {
    id: 1008,
    groupId: 1,
    transactionId: 2,
    description: "Nominal tiket pada struk berbeda dari jumlah yang dibagikan.",
    submittedBy: "Rasyid Rayhan",
    status: "pending",
  },
  {
    id: 1009,
    groupId: 1,
    transactionId: 1,
    description: "Ada satu item yang tidak saya pesan.",
    submittedBy: "Bintang Khalifa",
    status: "accepted",
    resolvedBy: currentUser.name,
    resolvedByRole: "OWNER",
  },
  {
    id: 1010,
    groupId: 1,
    transactionId: 3,
    description: "Saya tidak menerima item tambahan yang tercantum.",
    submittedBy: "Bintang Khalifa",
    status: "rejected",
    resolvedBy: currentUser.name,
    resolvedByRole: "OWNER",
  },
];

function equalSplits(amount: number) {
  const share = Math.floor(amount / transactionMembers.length);
  return transactionMembers.map((memberName, index) => ({
    memberName,
    amount: index === transactionMembers.length - 1
      ? amount - share * (transactionMembers.length - 1)
      : share,
  }));
}

export const transactions: Transaction[] = [
  {
    id: 1,
    name: "Pizza Pora",
    detail: "Dibayar oleh Bintang · 3 anggota",
    amount: 304000,
    status: "Lunas",
    month: "Des",
    items: [
      { id: 1, quantity: "1", name: "Pizza Large", price: 160000 },
      { id: 2, quantity: "1", name: "Garlic Bread", price: 40000 },
      { id: 3, quantity: "3", name: "Ice Sweet Tea", price: 48000 },
      { id: 4, quantity: "1", name: "Kentang Goreng", price: 32000 },
      { id: 5, quantity: "1", name: "Lemon Squash", price: 24000 },
    ],
    splits: [
      { memberName: transactionMembers[0], amount: 101333 },
      { memberName: transactionMembers[1], amount: 101334 },
      { memberName: transactionMembers[2], amount: 101333 },
    ],
  },
  {
    id: 2,
    name: "Tiket Kereta",
    detail: "Dibayar oleh Aqidatul · 3 anggota",
    amount: 450000,
    status: "Aktif",
    month: "Des",
    items: [{ id: 1, quantity: "3", name: "Tiket kereta", price: 450000 }],
    splits: equalSplits(450000),
  },
  {
    id: 3,
    name: "Sarapan Malioboro",
    detail: "Dibayar oleh Rasyid · 3 anggota",
    amount: 126000,
    status: "Aktif",
    month: "Nov",
    items: [{ id: 1, quantity: "1", name: "Sarapan", price: 126000 }],
    splits: equalSplits(126000),
  },
  {
    id: 4,
    name: "Sewa Motor",
    detail: "Dibayar oleh Bintang · 3 anggota",
    amount: 240000,
    status: "Menunggu",
    month: "Nov",
    items: [{ id: 1, quantity: "1", name: "Sewa motor", price: 240000 }],
    splits: equalSplits(240000),
  },
];

export const receiptItems = [
  ["2", "Sabun Cuci Piring", "Rp30.000"], ["1", "Detergen Bubuk", "Rp45.000"],
  ["2", "Minyak Goreng (2 Liter)", "Rp70.000"], ["1", "Beras Premium (5 kg)", "Rp75.000"],
  ["3", "Tisu Wajah", "Rp36.000"], ["1", "Pembersih Lantai", "Rp18.000"],
  ["2", "Pasta Gigi", "Rp24.000"], ["1", "Sabun Mandi Cair", "Rp32.000"], ["2", "Galon", "Rp40.000"],
];

export const receiptTotal = "Rp456.000";

export const extractedItems = [
  ["1", "Pizza Large", "Rp160.000"], ["1", "Garlic Bread", "Rp40.000"],
  ["3", "Ice Sweet Tea", "Rp48.000"], ["1", "Kentang Goreng", "Rp32.000"], ["1", "Lemon Squash", "Rp24.000"],
];

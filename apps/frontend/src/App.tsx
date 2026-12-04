import { useEffect, useRef, useState } from "react";
import { logout as apiLogout } from "@/api/auth";
import { cancelPayment, confirmPayment, createPayment, rejectPayment } from "@/api/payments";
import { voteApproval } from "@/api/approvals";
import { createComplaint, decideComplaint, type ComplaintCorrection } from "@/api/complaints";
import { api, getSession, setUnauthorizedHandler } from "@/api/client";
import { getUnreadCount } from "@/api/notifications";
import { loadGroupFeed } from "@/api/feed";
import { createGroup, joinGroup as joinGroupApi, listGroupsWithTasks, listMembers } from "@/api/groups";
import {
  createTransaction,
  getReceiptItems,
  patchTransaction,
  saveReceiptItems,
  submitTransaction,
  uploadReceipt,
  verifyReceipt,
} from "@/api/transactions";
import type { ApiUser } from "@/types/api";
import { DesktopWelcome, Sidebar } from "@/components/layout";
import AuthPage from "@/features/auth";
import ChatPage from "@/features/chat";
import { GroupDetailPage, GroupFormPage, HomePage } from "@/features/groups";
import PaymentPage from "@/features/payments";
import ProfilePage from "@/features/profile";
import { NotificationsPage } from "@/features/notifications";
import { ReviewPage, TransactionDetailPage, UploadPage } from "@/features/transactions";
import type {
  Group,
  GroupRole,
  GroupTab,
  PaymentDraft,
  PaymentSubmission,
  PushDirection,
  ReceiptDraft,
  ReceiptSubmission,
  ReviewPayload,
  Route,
  Transaction,
  TransactionComplaint,
} from "@/types";
import "./App.css";

// Pengganti sementara sebelum pengguna memilih grup; layar yang memakainya baru bisa dibuka setelah grup dipilih.
const NO_GROUP: Group = {
  id: 0,
  name: "",
  members: "",
  memberList: [],
  balance: 0,
  role: "MEMBER",
  pendingTasks: 0,
  createdMonth: new Date().getMonth(),
};

export default function App() {
  const [route, setRoute] = useState<Route>(() => (getSession() ? "home" : "auth"));
  const [direction, setDirection] = useState<PushDirection>("none");
  const [transitionKey, setTransitionKey] = useState(0);
  const [focusComplaintId, setFocusComplaintId] = useState<number | null>(null);
  const [syncTick, setSyncTick] = useState(0); // naik tiap data umpan diperbarui; layar yang memuat sendiri ikut memuat ulang
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<Group>(NO_GROUP);
  const [userName, setUserName] = useState("");
  const [meId, setMeId] = useState<number | null>(null);
  const [tab, setTab] = useState<GroupTab>("transaksi");
  const [paymentUploaded, setPaymentUploaded] = useState(false);
  const [receiptDraft, setReceiptDraft] = useState<ReceiptDraft | null>(null);
  const [groupMembers, setGroupMembers] = useState<{ id: number; name: string; role: GroupRole }[]>([]);
  const [receiptSubmissions, setReceiptSubmissions] = useState<ReceiptSubmission[]>([]);
  const [transactionRecords, setTransactionRecords] = useState<Transaction[]>([]);
  const [transactionComplaints, setTransactionComplaints] = useState<TransactionComplaint[]>([]);
  const [paymentSubmissions, setPaymentSubmissions] = useState<PaymentSubmission[]>([]);
  const [paymentDraft, setPaymentDraft] = useState<PaymentDraft | null>(null);
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  const [transactionReturn, setTransactionReturn] = useState<Route>("group");
  const [unread, setUnread] = useState(0);
  const feedUrls = useRef<string[]>([]);
  const feedTicket = useRef(0);

  function revokeFeedUrls() {
    feedUrls.current.forEach((url) => URL.revokeObjectURL(url));
    feedUrls.current = [];
  }

  useEffect(() => revokeFeedUrls, []);

  useEffect(() => {
    // Sesi habis: kosongkan data sesi lama dan kembali ke layar Masuk, bukan menampilkan layar kosong.
    setUnauthorizedHandler(() => {
      resetSessionState();
      setDirection("down");
      setTransitionKey((key) => key + 1);
      setRoute("auth");
    });
  }, []);

  const isAuthRoute = route === "auth";
  useEffect(() => {
    if (isAuthRoute) return;
    api
      .get<ApiUser>("/me")
      .then((me) => {
        setUserName(me.name);
        setMeId(me.id);
      })
      .catch(() => {});
    listGroupsWithTasks()
      .then(setGroups)
      .catch(() => {});
  }, [isAuthRoute]);

  // Umpan grup (transaksi, persetujuan, pelunasan, komplain) dimuat dari backend setiap grup
  // dibuka. Permintaan yang tertinggal oleh yang lebih baru dibuang supaya tidak menimpa data baru.
  async function refreshFeed(groupId = selectedGroup.id) {
    if (meId === null || groupId === 0) return;
    const ticket = ++feedTicket.current;
    try {
      const feed = await loadGroupFeed(groupId, meId);
      if (ticket !== feedTicket.current) {
        feed.blobUrls.forEach((url) => URL.revokeObjectURL(url));
        return;
      }
      revokeFeedUrls();
      feedUrls.current = feed.blobUrls;
      setTransactionRecords(feed.transactions);
      setReceiptSubmissions(feed.receipts);
      setPaymentSubmissions(feed.payments);
      setTransactionComplaints(feed.complaints);
      // Gambar menyusul di latar belakang; teks dan tombol sudah bisa dipakai.
      void feed.loadImages((kind, id, url) => {
        if (ticket !== feedTicket.current) return false;
        if (kind === "receipt") setReceiptSubmissions((rows) => rows.map((r) => (r.id === id ? { ...r, imageUrl: url } : r)));
        else setPaymentSubmissions((rows) => rows.map((p) => (p.id === id ? { ...p, imageUrl: url } : p)));
        return true;
      });
      setSyncTick((n) => n + 1);
    } catch {
      /* data lama tetap tampil; pengguna bisa membuka ulang layar */
    }
  }

  const inGroupArea = route === "group" || route === "history" || route === "transaction";
  useEffect(() => {
    if (inGroupArea) void refreshFeed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroup.id, meId, inGroupArea]);

  function navigate(nextRoute: Route, nextDirection: PushDirection = "left") {
    setDirection(nextDirection);
    setTransitionKey((key) => key + 1);
    setRoute(nextRoute);
  }

  function loadGroupMembers(groupId: number) {
    return listMembers(groupId)
      .then((rows) => {
        const list = rows.map((row) => ({ id: row.user.id, name: row.user.name, role: row.role }));
        setGroupMembers(list);
        return list;
      })
      .catch(() => null);
  }

  function selectGroup(group: Group) {
    setGroupMembers([]);
    loadGroupMembers(group.id);
    setSelectedGroup(group);
    setTab("transaksi");
    setTransactionRecords([]);
    setReceiptSubmissions([]);
    setPaymentSubmissions([]);
    setTransactionComplaints([]);
    navigate("history", "left");
  }

  function openTransaction(transaction: Transaction, returnTo: Route) {
    setSelectedTransaction(transaction);
    setTransactionReturn(returnTo);
    navigate("transaction", "left");
  }

  function updateMemberRole(memberId: string, role: Exclude<GroupRole, "OWNER">) {
    updateSelectedGroup({
      memberList: selectedGroup.memberList.map((member) =>
        member.id === memberId ? { ...member, role } : member,
      ),
    });
  }

  async function addGroup(name: string, idempotencyKey: string) {
    const { group } = await createGroup(name, idempotencyKey);
    setGroups((items) => [group, ...items]);
    setSelectedGroup(group);
    navigate("history", "up");
  }

  async function joinGroup(code: string, idempotencyKey: string): Promise<void> {
    const result = await joinGroupApi(code, idempotencyKey);
    if (result.outcome !== "JOINED") {
      throw new Error("Permintaan gabung terkirim. Tunggu persetujuan admin grup.");
    }
    const fresh = await listGroupsWithTasks();
    setGroups(fresh);
    const joined = fresh.find((group) => group.id === result.group.id);
    if (joined) {
      setSelectedGroup(joined);
      navigate("history", "up");
    } else {
      navigate("home", "up");
    }
  }

  async function refreshGroups(left = false) {
    const fresh = await listGroupsWithTasks();
    setGroups(fresh);
    if (left) {
      navigate("home", "right");
      return;
    }
    const current = fresh.find((group) => group.id === selectedGroup.id);
    if (current) setSelectedGroup(current);
  }

  function updateSelectedGroup(update: Partial<Group>) {
    const updated = { ...selectedGroup, ...update };
    setSelectedGroup(updated);
    setGroups((items) => items.map((group) => (group.id === updated.id ? updated : group)));
  }

  function refreshUnread() {
    getUnreadCount()
      .then(setUnread)
      .catch(() => {});
  }

  useEffect(() => {
    if (!isAuthRoute) refreshUnread();
  }, [isAuthRoute, route]);

  // Saldo di header dan lencana tugas diambil ulang setiap pengguna kembali ke Beranda atau grup,
  // supaya tidak tertinggal setelah aksi di layar lain.
  useEffect(() => {
    if (route === "home" || route === "group") refreshGroups().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);

  // Sinkron otomatis: saat tab terlihat, umpan grup, saldo, tugas, dan lonceng diambil ulang berkala
  // dan setiap pengguna kembali ke tab ini, sehingga aksi anggota lain (konfirmasi struk, komplain,
  // koreksi tagihan, pelunasan) muncul tanpa harus memuat ulang halaman.
  useEffect(() => {
    if (isAuthRoute || meId === null) return;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      refreshUnread();
      if (route === "home") refreshGroups().catch(() => {});
      if (inGroupArea) {
        void Promise.all([refreshFeed(), refreshGroups().catch(() => {})]);
        if (selectedGroup.id !== 0) void loadGroupMembers(selectedGroup.id);
      }
    };
    const timer = window.setInterval(tick, 20000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthRoute, meId, route, inGroupArea, selectedGroup.id]);

  async function afterAction() {
    refreshUnread();
    await Promise.all([refreshFeed(), refreshGroups()]);
  }

  // --- struk: buat draf, unggah, verifikasi (langkah 2), lalu periksa dan kirim (langkah 3) ---
  function startReceipt() {
    setReceiptDraft(null);
    navigate("upload", "left");
    loadGroupMembers(selectedGroup.id);
  }

  async function verifyReceiptFile(file: File) {
    const groupId = selectedGroup.id;
    let transactionId = receiptDraft?.transactionId ?? null;
    if (transactionId === null) {
      // Nominal sementara; diganti dengan total sebenarnya di layar periksa.
      const created = await createTransaction(groupId, { description: "Struk", amount: 1, mode: "EQUAL_ALL" });
      transactionId = created.id;
    }
    await uploadReceipt(groupId, transactionId, file);
    const verified = await verifyReceipt(groupId, transactionId);
    await loadGroupMembers(groupId);
    const receipt = verified.transaction.receipt ?? null;
    const items = await getReceiptItems(groupId, transactionId).catch(() => null);
    const status = verified.decision.status;
    setReceiptDraft({
      transactionId,
      total: verified.detected.total,
      merchant: receipt?.detected.merchant ?? null,
      failed: status !== "VERIFIED",
      reasonText: receipt?.reasonText ?? null,
      items: (items?.items ?? []).map((item) => ({
        quantity: String(item.qty),
        name: item.name,
        price: item.subtotal,
      })),
    });
    return { failed: status === "FAILED", message: receipt?.reasonText ?? undefined };
  }

  async function confirmReceipt(payload: ReviewPayload) {
    if (!receiptDraft) throw new Error("Struk belum diunggah.");
    const groupId = selectedGroup.id;
    const transactionId = receiptDraft.transactionId;
    await patchTransaction(groupId, transactionId, {
      description: payload.name,
      amount: payload.amount,
      mode: payload.mode,
      ...(payload.participants ? { participants: payload.participants } : {}),
    });
    if (payload.items.length > 0 || receiptDraft.items.length > 0) {
      await saveReceiptItems(groupId, transactionId, payload.items.map((item) => ({ ...item, unitPrice: Math.round(item.subtotal / item.qty) })));
    }
    await submitTransaction(groupId, transactionId);
    setReceiptDraft(null);
    await afterAction();
    setTab("transaksi");
    navigate("group", "right");
  }

  // --- tugas admin dan anggota ---
  async function resolveReceipt(id: number, status: "approved" | "rejected") {
    await voteApproval(selectedGroup.id, id, status === "approved" ? "APPROVE" : "REJECT");
    await afterAction();
  }

  async function resolveComplaint(
    id: number,
    status: "accepted" | "rejected",
    reason?: string,
    correction?: ComplaintCorrection | null,
  ) {
    await decideComplaint(selectedGroup.id, id, status === "accepted" ? "ACCEPTED" : "REJECTED", reason || undefined, correction ?? null);
    await afterAction();
  }

  async function resolvePayment(id: number, status: "confirmed" | "rejected", reason?: string) {
    if (status === "confirmed") await confirmPayment(selectedGroup.id, id);
    else await rejectPayment(selectedGroup.id, id, reason ?? "");
    await afterAction();
  }

  async function cancelOwnPayment(id: number) {
    await cancelPayment(selectedGroup.id, id);
    await afterAction();
  }

  async function submitComplaint(description: string) {
    if (!selectedTransaction) return;
    await createComplaint(selectedGroup.id, selectedTransaction.id, description);
    await afterAction();
  }

  // --- pelunasan ---
  async function sendPayment(draft: PaymentDraft, proof?: File) {
    if (draft.receiverId === undefined || draft.methodType === undefined) {
      throw new Error("Detail pelunasan tidak lengkap.");
    }
    await createPayment(
      selectedGroup.id,
      {
        receiverId: draft.receiverId,
        amount: draft.amount,
        methodType: draft.methodType,
        methodId: draft.methodId,
      },
      proof,
    );
    setPaymentDraft(null);
    setPaymentUploaded(false);
    await afterAction();
    navigate("history", "right");
  }

  function logout() {
    void apiLogout();
    resetSessionState();
    navigate("auth", "down");
  }

  function resetSessionState() {
    revokeFeedUrls();
    setGroups([]);
    setSelectedGroup(NO_GROUP);
    setUserName("");
    setUnread(0);
    setMeId(null);
    setSelectedTransaction(null);
    setTransactionRecords([]);
    setTransactionComplaints([]);
    setPaymentSubmissions([]);
    setReceiptSubmissions([]);
    setReceiptDraft(null);
    setPaymentDraft(null);
    setTransactionReturn("group");
    setTab("transaksi");
    setPaymentUploaded(false);
  }

  // Peringatan di layar periksa untuk pengaju yang owner/admin tunggal (poin persetujuan).
  const isAdminRole = (role: GroupRole) => role === "OWNER" || role === "ADMIN";
  const otherMembers = groupMembers.filter((member) => member.id !== meId);
  const approvalWarning =
    groupMembers.length > 0 && isAdminRole(selectedGroup.role)
      ? otherMembers.length === 0
        ? {
            title: "Kamu satu-satunya anggota grup",
            text: "Tidak ada yang bisa mengonfirmasi, jadi tagihan ini langsung berlaku. Ajak anggota lain bergabung dulu supaya patungan bisa berjalan.",
          }
        : !otherMembers.some((member) => isAdminRole(member.role))
          ? {
              title: "Kamu satu-satunya owner/admin di grup ini",
              text: "Tidak ada admin lain yang bisa mengonfirmasi tagihanmu, sehingga persetujuan diminta dari suara anggota lain. Jadikan satu anggota sebagai admin lewat tab Anggota di detail grup agar tagihan cukup dikonfirmasi satu admin.",
            }
          : null
      : null;

  const isWorkspace = [
    "group",
    "upload",
    "review",
    "history",
    "transaction",
    "payment",
    "profile",
    "notifications",
  ].includes(route);

  const workspaceContent =
    route === "group" ? (
      <GroupDetailPage
        group={selectedGroup}
        tab={tab}
        setTab={setTab}
        navigate={navigate}
        transactions={transactionRecords}
        complaints={transactionComplaints}
        onOpenTransaction={(transaction) => openTransaction(transaction, "group")}
        onRename={(name) => updateSelectedGroup({ name })}
        onUpdateMemberRole={updateMemberRole}
        onGroupChanged={refreshGroups}
        receiptSubmissions={receiptSubmissions}
        onResolveReceiptTask={resolveReceipt}
        paymentSubmissions={paymentSubmissions}
        onResolvePaymentTask={resolvePayment}
        onResolveComplaintTask={resolveComplaint}
        onCancelPayment={cancelOwnPayment}
        syncTick={syncTick}
        focusComplaintId={focusComplaintId}
        onFocusHandled={() => setFocusComplaintId(null)}
      />
    ) : route === "upload" ? (
      <UploadPage
        kind="receipt"
        onBack={() => navigate("history", "right")}
        onVerifyReceipt={verifyReceiptFile}
        onContinue={() => navigate("review", "up")}
      />
    ) : route === "review" && receiptDraft ? (
      <ReviewPage
        approvalWarning={approvalWarning}
        key={groupMembers.map((member) => member.id).join(",")}
        draft={receiptDraft}
        members={groupMembers}
        onBack={() => navigate("upload", "down")}
        onConfirm={confirmReceipt}
      />
    ) : route === "history" ? (
      <ChatPage
        group={selectedGroup}
        userName={userName}
        meId={meId}
        receiptSubmissions={receiptSubmissions}
        payments={paymentSubmissions}
        complaints={transactionComplaints}
        transactions={transactionRecords}
        onBack={() => navigate("home", "right")}
        onDetail={() => navigate("group", "left")}
        onAddBill={startReceipt}
        onAddPayment={() => {
          setPaymentUploaded(false);
          navigate("payment", "left");
        }}
        onOpenTransaction={(transaction) => openTransaction(transaction, "history")}
        onOpenComplaint={(complaintId) => {
          setTab("tugas");
          setFocusComplaintId(complaintId);
          navigate("group", "left");
        }}
      />
    ) : route === "transaction" && selectedTransaction ? (
      <TransactionDetailPage
        groupId={selectedGroup.id}
        transaction={transactionRecords.find((t) => t.id === selectedTransaction.id) ?? selectedTransaction}
        onBack={() => navigate(transactionReturn, "right")}
        onPay={() => navigate("payment", "left")}
        onSubmitComplaint={submitComplaint}
      />
    ) : route === "payment" && !paymentUploaded ? (
      <PaymentPage
        groupId={selectedGroup.id}
        groupName={selectedGroup.name}
        onBack={() => navigate("group", "right")}
        onUpload={async (draft) => {
          if (draft.methodType === "CASH") {
            await sendPayment(draft);
            return;
          }
          setPaymentDraft(draft);
          setPaymentUploaded(true);
          navigate("payment", "up");
        }}
      />
    ) : route === "payment" ? (
      <UploadPage
        kind="payment"
        onBack={() => {
          setPaymentUploaded(false);
          navigate("payment", "down");
        }}
        onContinue={async (_, file) => {
          if (!file || !paymentDraft) {
            throw new Error("Bukti atau detail pelunasan tidak tersedia.");
          }
          await sendPayment(paymentDraft, file);
        }}
      />
    ) : route === "notifications" ? (
      <NotificationsPage onBack={() => navigate("home", "right")} onChanged={refreshUnread} />
    ) : (
      <ProfilePage
        name={userName}
        onSaveName={(name) => {
          setUserName(name);
          // Nama baru langsung dipakai di grup, chat, dan daftar anggota.
          void afterAction();
          if (selectedGroup.id !== 0) void loadGroupMembers(selectedGroup.id);
        }}
        onBack={() => navigate("home", "right")}
        onLogout={logout}
      />
    );

  const desktopContent =
    route === "home" ? (
      <DesktopWelcome />
    ) : route === "join" ? (
      <GroupFormPage mode="join" onBack={() => navigate("home", "up")} onSave={joinGroup} onNeedMethod={() => navigate("profile", "left")} />
    ) : route === "new" ? (
      <GroupFormPage mode="new" onBack={() => navigate("home", "up")} onSave={addGroup} onNeedMethod={() => navigate("profile", "left")} />
    ) : (
      workspaceContent
    );

  if (route === "auth") {
    return (
      <div className="route-viewport route-viewport--auth">
        <div className={`route route-push-${direction}`} key={`${route}-${transitionKey}`}>
          <AuthPage onComplete={() => navigate("home", "up")} />
        </div>
      </div>
    );
  }

  return (
    <div className="route-viewport">
      <div className="mobile-app">
        <div className={`route route-push-${direction}`} key={`mobile-${route}-${transitionKey}`}>
          {route === "home" && (
            <HomePage
              name={userName}
              groups={groups}
              navigate={navigate}
              selectGroup={selectGroup}
              unread={unread}
            />
          )}
          {route === "join" && (
            <GroupFormPage mode="join" onBack={() => navigate("home", "up")} onSave={joinGroup} onNeedMethod={() => navigate("profile", "left")} />
          )}
          {route === "new" && (
            <GroupFormPage mode="new" onBack={() => navigate("home", "up")} onSave={addGroup} onNeedMethod={() => navigate("profile", "left")} />
          )}
          {isWorkspace && workspaceContent}
        </div>
      </div>

      <div className="desktop-app">
        <Sidebar
          name={userName}
          groups={groups}
          activeId={route === "home" ? undefined : selectedGroup.id}
          onSelect={selectGroup}
          onHome={() => navigate("home", "right")}
          onProfile={() => navigate("profile", "left")}
          unread={unread}
          onNotifications={() => navigate("notifications", "left")}
          onJoin={() => navigate("join", "down")}
          onNew={() => navigate("new", "down")}
        />
        <div className="desktop-main">
          <div
            className={`desktop-route route-push-${direction}`}
            key={`desktop-${route}-${transitionKey}`}
          >
            {desktopContent}
          </div>
        </div>
      </div>
    </div>
  );
}

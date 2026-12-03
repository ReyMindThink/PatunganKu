import { useEffect, useRef, useState } from "react";
import Avatar, { groupTone } from "@/components/ui/Avatar";
import Icon from "@/components/ui/Icon";
import { Page, PageHeader } from "@/components/layout";
import { api, ApiError } from "@/api/client";
import {
  getBalances,
  getDebts,
  getGroup,
  getTasks,
  listMembers,
  renameGroup,
  setMemberRole,
  leaveGroup,
  removeGroupMember,
  transferGroupOwnership,
} from "@/api/groups";
import type {
  GroupBalances,
  GroupDebts,
  GroupDetail as GroupDetailData,
  GroupMemberRow,
  GroupTasks,
  ApiUser,
} from "@/types/api";
import type {
  Group,
  GroupTab,
  PaymentSubmission,
  PushDirection,
  ReceiptSubmission,
  Route,
  Transaction,
  TransactionComplaint,
} from "@/types";
import formatRupiah from "@/utils/formatCurrency";
import { roleLabels } from "@/utils/labels";
import "./GroupDetailPage.css";

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
}

// Kartu tugas karangan dimatikan; disambungkan ke backend di langkah transaksi, pelunasan, dan komplain.
const MOCK_TASK_CARDS: boolean = false;

type TaskFilter = "all" | "approval" | "complaint" | "payment";

export default function GroupDetail({
  group,
  tab,
  setTab,
  navigate,
  onOpenTransaction,
  onRename,
  onUpdateMemberRole,
  onResolveTask,
  receiptSubmissions,
  onResolveReceiptTask,
  paymentSubmissions,
  onResolvePaymentTask,
  transactions,
  complaints,
  onResolveComplaintTask,
  onGroupChanged,
}: {
  group: Group;
  tab: GroupTab;
  setTab: (tab: GroupTab) => void;
  navigate: (route: Route, direction: PushDirection) => void;
  onOpenTransaction: (transaction: Transaction) => void;
  onRename: (name: string) => void;
  onUpdateMemberRole: (memberId: string, role: "ADMIN" | "MEMBER") => void;
  onResolveTask: () => void;
  receiptSubmissions: ReceiptSubmission[];
  onResolveReceiptTask: (id: number, status: "approved" | "rejected") => void;
  paymentSubmissions: PaymentSubmission[];
  onResolvePaymentTask: (id: number, status: "confirmed" | "rejected") => void;
  transactions: Transaction[];
  complaints: TransactionComplaint[];
  onResolveComplaintTask: (id: number, status: "accepted" | "rejected") => void;
  onGroupChanged: (left?: boolean) => Promise<void>;
}) {
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"];
  const currentDate = new Date();
  const currentMonth = currentDate.getMonth();
  const currentYear = currentDate.getFullYear();
  const monthStart = Math.min(group.createdMonth, currentMonth);
  const months = monthNames.slice(monthStart, currentMonth + 1);
  const canManage = group.role === "OWNER" || group.role === "ADMIN";
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftName, setDraftName] = useState(group.name);
  const [copiedCode, setCopiedCode] = useState(false);
  const [pendingTasks, setPendingTasks] = useState(group.pendingTasks);
  const [activeMonth, setActiveMonth] = useState(monthNames[currentMonth]);
  const [taskFilter, setTaskFilter] = useState<TaskFilter>("all");
  const [openReceiptSubmissionId, setOpenReceiptSubmissionId] = useState<number | null>(
    receiptSubmissions[0]?.id ?? null,
  );
  const [openComplaintId, setOpenComplaintId] = useState<number | null>(null);
  const [openPaymentSubmissionId, setOpenPaymentSubmissionId] = useState<number | null>(null);
  const [isApprovalOpen, setIsApprovalOpen] = useState(false);
  const [approvalResolved, setApprovalResolved] = useState(false);
  const [taskPhoto, setTaskPhoto] = useState<{ src: string; alt: string } | null>(null);
  const monthTabsRef = useRef<HTMLDivElement>(null);
  const [detail, setDetail] = useState<GroupDetailData | null>(null);
  const [members, setMembers] = useState<GroupMemberRow[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const inviteCode = detail && !detail.codeHidden ? detail.code : null;
  const [tasks, setTasks] = useState<GroupTasks | null>(null);
  const [tasksFailed, setTasksFailed] = useState(false);
  const [balances, setBalances] = useState<GroupBalances | null>(null);
  const [debts, setDebts] = useState<GroupDebts | null>(null);
  const [moneyFailed, setMoneyFailed] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<{
    kind: "kick" | "owner" | "leave";
    userId?: number;
    name?: string;
  } | null>(null);
  const [dialogReason, setDialogReason] = useState("");
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);

  useEffect(() => {
    if (openMenuId === null) return;
    const close = () => setOpenMenuId(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [openMenuId]);

  useEffect(() => {
    setActionError(null);
  }, [group.id]);

  async function saveName() {
    const next = draftName.trim();
    if (!next || next === group.name) {
      setDraftName(group.name);
      setIsRenaming(false);
      return;
    }
    setActionError(null);
    try {
      await renameGroup(group.id, next);
      onRename(next);
      setIsRenaming(false);
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "Gagal mengubah nama grup.");
    }
  }

  const [myId, setMyId] = useState<number | null>(null);

  useEffect(() => {
    api
      .get<ApiUser>("/me")
      .then((me) => setMyId(me.id))
      .catch(() => {});
  }, []);

  async function runAction(task: () => Promise<void>, failMessage: string) {
    setBusy(true);
    setActionError(null);
    try {
      await task();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : failMessage);
    } finally {
      setBusy(false);
    }
  }

  function kickMember(userId: number, name: string) {
    setActionError(null);
    setDialogReason("");
    setDialog({ kind: "kick", userId, name });
  }

  function makeOwner(userId: number, name: string) {
    setActionError(null);
    setDialog({ kind: "owner", userId, name });
  }

  function leave() {
    setActionError(null);
    setDialog({ kind: "leave" });
  }

  function closeDialog() {
    if (!busy) setDialog(null);
  }

  function confirmDialog() {
    const current = dialog;
    if (!current) return;
    void runAction(async () => {
      if (current.kind === "kick" && current.userId !== undefined) {
        await removeGroupMember(group.id, current.userId, dialogReason.trim());
        setMembers(await listMembers(group.id));
        await onGroupChanged();
      } else if (current.kind === "owner" && current.userId !== undefined) {
        await transferGroupOwnership(group.id, current.userId);
        setMembers(await listMembers(group.id));
        await onGroupChanged();
      } else if (current.kind === "leave") {
        await leaveGroup(group.id);
        await onGroupChanged(true);
      }
      setDialog(null);
    }, "Aksi gagal. Coba lagi.");
  }

  async function changeRole(userId: number, role: "ADMIN" | "MEMBER") {
    setBusy(true);
    setActionError(null);
    try {
      await setMemberRole(group.id, userId, role);
      setMembers(await listMembers(group.id));
      onUpdateMemberRole(String(userId), role); // sinkron state induk (memberList lokal kosong, tanpa efek)
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "Gagal mengubah peran anggota.");
    } finally {
      setBusy(false);
    }
  }
  // baris milik sendiri: owes tidak null (anggota lain null, aturan utang privat)
  const orderedBalances = [...(balances?.members ?? [])].sort(
    (a, b) => Number(b.owes !== null) - Number(a.owes !== null),
  );

  useEffect(() => {
    setBalances(null);
    setDebts(null);
    setMoneyFailed(false);
  }, [group.id]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getBalances(group.id), getDebts(group.id)])
      .then(([balanceData, debtData]) => {
        if (cancelled) return;
        setBalances(balanceData);
        setDebts(debtData);
        setMoneyFailed(false);
      })
      .catch(() => {
        if (!cancelled) setMoneyFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [group.id, tab]);
  const realPendingTasks = tasks
    ? tasks.approvalsToVote +
      tasks.transactionsAwaitingAdmin +
      tasks.complaintsOpen +
      tasks.incomingPayments.pending
    : 0;

  useEffect(() => {
    setTasks(null);
    setTasksFailed(false);
  }, [group.id]);

  useEffect(() => {
    let cancelled = false;
    getTasks(group.id)
      .then((data) => {
        if (cancelled) return;
        setTasks(data);
        setTasksFailed(false);
      })
      .catch(() => {
        if (!cancelled) setTasksFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [group.id, tab]);

  useEffect(() => {
    let cancelled = false;
    setLoadState("loading");
    setDetail(null);
    setMembers([]);
    Promise.all([getGroup(group.id), listMembers(group.id)])
      .then(([groupData, memberRows]) => {
        if (cancelled) return;
        setDetail(groupData);
        setMembers(memberRows);
        setLoadState("ready");
      })
      .catch(() => {
        if (!cancelled) setLoadState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [group.id]);

  const visibleTransactions = transactions.filter((transaction) => transaction.month === activeMonth);
  const pendingReceiptSubmissions = receiptSubmissions.filter(
    (receipt) => receipt.groupId === group.id && receipt.status === "pending",
  );
  const pendingComplaints = complaints.filter(
    (complaint) => complaint.groupId === group.id && complaint.status === "pending",
  );
  const pendingPaymentSubmissions = paymentSubmissions.filter(
    (payment) => payment.groupId === group.id && payment.status === "pending",
  );
  const otherPendingTasks = Math.max(
    0,
    pendingTasks -
      pendingReceiptSubmissions.length -
      pendingComplaints.length -
      pendingPaymentSubmissions.length,
  );
  const showReceiptSubmissionTask =
    canManage &&
    MOCK_TASK_CARDS && pendingReceiptSubmissions.length > 0 &&
    (taskFilter === "all" || taskFilter === "approval");
  const showComplaintTasks =
    canManage &&
    MOCK_TASK_CARDS && pendingComplaints.length > 0 &&
    (taskFilter === "all" || taskFilter === "complaint");
  const showApprovalTask =
    canManage &&
    !approvalResolved &&
    MOCK_TASK_CARDS && otherPendingTasks > 0 &&
    (taskFilter === "all" || taskFilter === "approval");
  const showPaymentTasks =
    MOCK_TASK_CARDS && pendingPaymentSubmissions.length > 0 &&
    (taskFilter === "all" || taskFilter === "payment");
  const hasVisibleTasks =
    showReceiptSubmissionTask ||
    showComplaintTasks ||
    showApprovalTask ||
    showPaymentTasks;
  const taskFilters: { id: TaskFilter; label: string }[] = canManage
    ? [
        { id: "all", label: "Semua" },
        { id: "approval", label: "Persetujuan tagihan" },
        { id: "complaint", label: "Komplain" },
        { id: "payment", label: "Pelunasan masuk" },
      ]
    : [
        { id: "all", label: "Semua" },
        { id: "payment", label: "Pelunasan masuk" },
      ];

  useEffect(() => {
    setDraftName(group.name);
    setPendingTasks(group.pendingTasks);
    const tabs = monthTabsRef.current;
    if (tabs) tabs.scrollLeft = tabs.scrollWidth;
  }, [group.id, group.name, group.pendingTasks, group.createdMonth, currentMonth]);

  useEffect(() => {
    setTaskFilter("all");
  }, [group.id]);

  useEffect(() => {
    setActiveMonth(months[months.length - 1] ?? monthNames[currentMonth]);
  }, [group.id, group.createdMonth, currentMonth]);

  useEffect(() => {
    if (!taskPhoto) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTaskPhoto(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [taskPhoto]);

  return (
    <Page>
      <PageHeader
        title={group.name}
        subtitle={`${members.length > 0 ? `${members.length} anggota` : group.members} · ${roleLabels[group.role]}`}
        backLabel="Kembali ke linimasa"
        onBack={() => navigate("history", "right")}
      />

      <div className="detail-scroll">
        <div className="detail-container">
          <section className="group-identity">
            <Avatar size="lg" tone={groupTone(group.id)}>
              {group.name.slice(0, 1)}
            </Avatar>
            <div className="editable-group-name">
              {isRenaming ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void saveName();
                  }}
                >
                  <input
                    value={draftName}
                    maxLength={100}
                    onChange={(event) => setDraftName(event.target.value)}
                    autoFocus
                  />
                  <button type="submit">Simpan</button>
                </form>
              ) : (
                <>
                  <h1>{group.name}</h1>
                  {group.role === "OWNER" && (
                    <button
                      className="edit-name-button"
                      onClick={() => setIsRenaming(true)}
                      aria-label="Edit nama grup"
                    >
                      <Icon name="pencil" size={14} />
                    </button>
                  )}
                </>
              )}
            </div>
            <button
              className="code-chip"
              style={inviteCode ? undefined : { display: "none" }}
              onClick={() => {
                navigator.clipboard?.writeText(inviteCode ?? "");
                setCopiedCode(true);
              }}
            >
              <Icon name={copiedCode ? "check" : "copy"} size={14} />
              <span className="amount-mono">{inviteCode}</span>
              <small>{copiedCode ? "Tersalin" : "Salin kode"}</small>
            </button>
          </section>

          <section className="balance-cards" aria-label="Ringkasan saldo anggota">
            {orderedBalances.slice(0, 3).map((row) => (
              <article key={row.party.id}>
                <span>{row.party.name}</span>
                <strong
                  className={
                    "amount-mono" + (row.balance < 0 ? " negative" : row.balance > 0 ? " positive" : "")
                  }
                >
                  {formatRupiah(row.balance)}
                </strong>
              </article>
            ))}
          </section>

          {actionError && !dialog && <small role="alert">{actionError}</small>}

          <nav className="detail-tabs">
            <button className={tab === "anggota" ? "active" : ""} onClick={() => setTab("anggota")}>
              Anggota
            </button>
            <button className={tab === "transaksi" ? "active" : ""} onClick={() => setTab("transaksi")}>
              Transaksi
            </button>
            <button className={tab === "saldo" ? "active" : ""} onClick={() => setTab("saldo")}>
              Saldo
            </button>
            <button className={tab === "tugas" ? "active" : ""} onClick={() => setTab("tugas")}>
              Tugas {realPendingTasks > 0 && <b>{realPendingTasks}</b>}
            </button>
          </nav>

          {tab === "anggota" && (
            <section className="member-list-panel">
              <div className="member-list-heading">
                <h2>Anggota grup</h2>
                <small>{members.length} anggota</small>
              </div>
              {loadState === "loading" && <small>Memuat anggota...</small>}
              {loadState === "error" && <small>Gagal memuat anggota. Coba buka ulang grup ini.</small>}
              <div className="member-list">
                {members.map((member, index) => (
                  <div className="member-list-row" key={member.user.id}>
                    <Avatar size="sm" tone={groupTone(group.id + index)}>
                      {initials(member.user.name)}
                    </Avatar>
                    <span className="member-list-info">
                      <strong>{member.user.name}</strong>
                      <small>{roleLabels[member.role]}</small>
                    </span>
                    {canManage && member.role !== "OWNER" && member.user.id !== myId && (
                      <div className="member-menu">
                        <button
                          type="button"
                          className="member-menu-toggle"
                          aria-label={"Tindakan untuk " + member.user.name}
                          aria-haspopup="menu"
                          aria-expanded={openMenuId === member.user.id}
                          disabled={busy}
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpenMenuId((current) =>
                              current === member.user.id ? null : member.user.id,
                            );
                          }}
                        >
                          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                            <circle cx="3" cy="8" r="1.5" fill="currentColor" />
                            <circle cx="8" cy="8" r="1.5" fill="currentColor" />
                            <circle cx="13" cy="8" r="1.5" fill="currentColor" />
                          </svg>
                        </button>
                        {openMenuId === member.user.id && (
                          <div className="member-menu-list" role="menu">
                            {group.role === "OWNER" && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  void changeRole(
                                    member.user.id,
                                    member.role === "ADMIN" ? "MEMBER" : "ADMIN",
                                  );
                                }}
                              >
                                {member.role === "ADMIN" ? "Cabut admin" : "Jadikan admin"}
                              </button>
                            )}
                            {group.role === "OWNER" && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  makeOwner(member.user.id, member.user.name);
                                }}
                              >
                                Jadikan pemilik
                              </button>
                            )}
                            <button
                              type="button"
                              role="menuitem"
                              className="is-danger"
                              onClick={() => {
                                setOpenMenuId(null);
                                kickMember(member.user.id, member.user.name);
                              }}
                            >
                              Keluarkan
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            <button
              type="button"
              className="member-leave-button"
              disabled={busy}
              onClick={leave}
            >
              Keluar dari grup
            </button>
            </section>
          )}

          {tab === "transaksi" && (
            <section className="history-section">
              <div className="section-title">
                <div>
                  <span>Histori transaksi</span>
                  <small>{activeMonth} {currentYear}</small>
                </div>
                <button className="inline-action-btn" onClick={() => navigate("upload", "left")}>
                  <Icon name="plus" size={14} />
                  <span>Catat pengeluaran</span>
                </button>
              </div>
              <div className="month-tabs" ref={monthTabsRef}>
                {months.map((month) => (
                  <button
                    className={month === activeMonth ? "active" : ""}
                    onClick={() => setActiveMonth(month)}
                    key={month}
                  >
                    {month}
                  </button>
                ))}
              </div>
              <div className="transaction-list">
                {visibleTransactions.map((transaction) => (
                  <button
                    className="transaction-row"
                    key={transaction.id}
                    onClick={() => onOpenTransaction(transaction)}
                  >
                    <span>
                      <strong>{transaction.name}</strong>
                      <small>{transaction.detail}</small>
                    </span>
                    <span className="transaction-meta">
                      <strong className="amount-mono">
                        Rp{transaction.amount.toLocaleString("id-ID")}
                      </strong>
                      <small>{transaction.status}</small>
                    </span>
                  </button>
                ))}
                {visibleTransactions.length === 0 && (
                  <div className="month-empty">
                    <strong>Belum ada transaksi</strong>
                    <span>Tidak ada transaksi pada bulan {activeMonth}</span>
                  </div>
                )}
              </div>
            </section>
          )}

          {tab === "saldo" && (
            <section className="content-panel">
              <h2>Saldo dengan anggota</h2>
              {balances === null && !moneyFailed && <small>Memuat saldo...</small>}
              {moneyFailed && <small>Gagal memuat saldo. Coba buka ulang tab ini.</small>}
              {debts && debts.myDebts.length === 0 && debts.myReceivables.length === 0 && (
                <small>Kamu tidak punya utang atau piutang di grup ini.</small>
              )}
              {debts &&
                debts.myDebts.map((debt) => (
                  <div className="balance-person" key={"d" + debt.to.id}>
                    <Avatar size="sm">{initials(debt.to.name)}</Avatar>
                    <span>
                      <strong>Kamu berutang ke {debt.to.name}</strong>
                    </span>
                    <b className="amount-mono negative">{formatRupiah(debt.amount)}</b>
                  </div>
                ))}
              {debts &&
                debts.myReceivables.map((credit) => (
                  <div className="balance-person" key={"r" + credit.from.id}>
                    <Avatar size="sm">{initials(credit.from.name)}</Avatar>
                    <span>
                      <strong>{credit.from.name} berutang ke kamu</strong>
                    </span>
                    <b className="amount-mono positive">{formatRupiah(credit.amount)}</b>
                  </div>
                ))}
              {orderedBalances.length > 0 && <h2>Semua anggota</h2>}
              {orderedBalances.map((row) => {
                const isMe = row.owes !== null;
                return (
                  <div className="balance-person" key={row.party.id}>
                    <Avatar size="sm">{initials(row.party.name)}</Avatar>
                    <span>
                      <strong>
                        {row.party.name}
                        {isMe ? " (kamu)" : ""}
                      </strong>
                      <small>
                        {isMe
                          ? "Utang " + formatRupiah(row.owes ?? 0) + " · Piutang " + formatRupiah(row.owed ?? 0)
                          : "Hanya total yang terlihat"}
                      </small>
                    </span>
                    <b
                      className={
                        "amount-mono" + (row.balance < 0 ? " negative" : row.balance > 0 ? " positive" : "")
                      }
                    >
                      {row.balance === 0
                        ? "Lunas"
                        : (row.balance < 0 ? "Berutang " : "Menerima ") + formatRupiah(Math.abs(row.balance))}
                    </b>
                  </div>
                );
              })}
            </section>
          )}

          {tab === "tugas" && (
            <section className="content-panel">
              <h2>Perlu tindakan</h2>
              {tasks === null && !tasksFailed && <small>Memuat tugas...</small>}
              {tasksFailed && <small>Gagal memuat tugas. Coba buka ulang tab ini.</small>}
              {tasks &&
                [
                  { key: "approval", label: "Persetujuan tagihan", text: tasks.approvalsToVote + " menunggu suaramu", show: tasks.approvalsToVote > 0 },
                  { key: "admin", label: "Menunggu admin", text: tasks.transactionsAwaitingAdmin + " tagihan menunggu keputusan admin", show: tasks.isAdmin && tasks.transactionsAwaitingAdmin > 0 },
                  { key: "complaint", label: "Komplain", text: tasks.complaintsOpen + " komplain terbuka", show: tasks.complaintsOpen > 0 },
                  { key: "payment", label: "Pelunasan masuk", text: tasks.incomingPayments.pending + " menunggu konfirmasi · " + formatRupiah(tasks.incomingPayments.total), show: tasks.incomingPayments.pending > 0 },
                ]
                  .filter((row) => row.show)
                  .map((row) => (
                    <article className="task-card" key={row.key}>
                      <div className="task-summary">
                        <span>
                          <span className="status-pill">{row.label}</span>
                          <strong>{row.text}</strong>
                        </span>
                      </div>
                    </article>
                  ))}
              <nav className="task-filters" aria-label="Filter tugas" style={{ display: "none" }}>
                {taskFilters.map((filter) => (
                  <button
                    className={taskFilter === filter.id ? "active" : ""}
                    type="button"
                    aria-pressed={taskFilter === filter.id}
                    onClick={() => setTaskFilter(filter.id)}
                    key={filter.id}
                  >
                    {filter.label}
                  </button>
                ))}
              </nav>
              {!hasVisibleTasks && tasks !== null && realPendingTasks === 0 && (
                <div className="empty-state">
                  <strong>
                    {pendingTasks === 0 ? "Semua tugas selesai" : "Tidak ada tugas pada filter ini"}
                  </strong>
                  <p>
                    {pendingTasks === 0
                      ? "Tidak ada tagihan atau pelunasan yang menunggu persetujuan"
                      : "Pilih kategori lain untuk melihat tugas yang tersedia"}
                  </p>
                </div>
              )}
              {showReceiptSubmissionTask &&
                pendingReceiptSubmissions.map((receipt) => {
                  const isOpen = openReceiptSubmissionId === receipt.id;
                  const isForEveryone =
                    receipt.memberNames.length === group.memberList.length &&
                    group.memberList.every((member) => receipt.memberNames.includes(member.name));
                  const recipients = isForEveryone
                    ? "Semua anggota"
                    : receipt.memberNames.join(", ") || "Anggota terpilih";
                  return (
                    <article
                      className={`task-card approval-task ${isOpen ? "is-open" : ""}`}
                      key={receipt.id}
                    >
                      <button
                        className="task-summary"
                        onClick={() =>
                          setOpenReceiptSubmissionId((current) =>
                            current === receipt.id ? null : receipt.id,
                          )
                        }
                      >
                        <span>
                          <span className="status-pill">Persetujuan tagihan baru</span>
                          <strong>
                            {receipt.name} · Rp{receipt.amount.toLocaleString("id-ID")}
                          </strong>
                          <small>Diajukan {receipt.submittedBy}</small>
                        </span>
                        <span className="task-toggle">
                          <Icon name={isOpen ? "minus" : "plus"} size={16} />
                        </span>
                      </button>
                      {isOpen && (
                        <div className="task-review">
                          <button
                            type="button"
                            className="task-image-button"
                            aria-label={`Buka foto struk ${receipt.name}`}
                            onClick={() =>
                              setTaskPhoto({
                                src: receipt.imageUrl ?? "/assets/images/receipt-photo.png",
                                alt: `Foto struk ${receipt.name}`,
                              })
                            }
                          >
                            <img
                              src={receipt.imageUrl ?? "/assets/images/receipt-photo.png"}
                              alt={`Foto struk ${receipt.name}`}
                            />
                          </button>
                          <dl>
                            <div>
                              <dt>Nama transaksi</dt>
                              <dd>{receipt.name}</dd>
                            </div>
                            <div>
                              <dt>Total struk</dt>
                              <dd className="amount-mono">
                                Rp{receipt.amount.toLocaleString("id-ID")}
                              </dd>
                            </div>
                            <div>
                              <dt>Ditagihkan kepada</dt>
                              <dd>{recipients}</dd>
                            </div>
                            <div>
                              <dt>Verifikasi AI</dt>
                              <dd>
                                {receipt.verificationFailed ? "Belum berhasil" : "Berhasil"}
                              </dd>
                            </div>
                          </dl>
                          <section className="receipt-split-details">
                            <h3>Detail pembagian tagihan</h3>
                            <ul>
                              {receipt.splits.map((split) => (
                                <li key={split.memberName}>
                                  <span>{split.memberName}</span>
                                  <strong className="amount-mono">
                                    Rp{split.amount.toLocaleString("id-ID")}
                                  </strong>
                                </li>
                              ))}
                            </ul>
                          </section>
                          {receipt.verificationFailed && (
                            <div className="receipt-ai-review" role="status">
                              <strong>Perlu pemeriksaan manual</strong>
                              <span>
                                AI belum dapat memastikan bahwa foto ini merupakan struk yang
                                terbaca. Periksa foto dan rincian sebelum menyetujui.
                              </span>
                            </div>
                          )}
                          <div className="task-actions">
                            <button
                              className="secondary-action"
                              onClick={() => {
                                onResolveReceiptTask(receipt.id, "rejected");
                                setPendingTasks((value) => Math.max(0, value - 1));
                              }}
                            >
                              Tolak
                            </button>
                            <button
                              className="solid-action"
                              onClick={() => {
                                onResolveReceiptTask(receipt.id, "approved");
                                setPendingTasks((value) => Math.max(0, value - 1));
                              }}
                            >
                              Setujui
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              {showComplaintTasks &&
                pendingComplaints.map((complaint) => {
                  const linkedTransaction = transactions.find(
                    (transaction) => transaction.id === complaint.transactionId,
                  );
                  const isOpen = openComplaintId === complaint.id;
                  return (
                    <article
                      className={`task-card approval-task ${isOpen ? "is-open" : ""}`}
                      key={complaint.id}
                    >
                      <button
                        className="task-summary"
                        onClick={() =>
                          setOpenComplaintId((current) =>
                            current === complaint.id ? null : complaint.id,
                          )
                        }
                      >
                        <span>
                          <span className="status-pill">Komplain transaksi</span>
                          <strong>{linkedTransaction?.name ?? "Transaksi tidak ditemukan"}</strong>
                          <small>Diajukan {complaint.submittedBy}</small>
                        </span>
                        <span className="task-toggle">
                          <Icon name={isOpen ? "minus" : "plus"} size={16} />
                        </span>
                      </button>
                      {isOpen && (
                        <div className="task-review">
                          <strong>Detail komplain</strong>
                          <p className="complaint-description">{complaint.description}</p>
                          {linkedTransaction && (
                            <button
                              className="complaint-link-button"
                              onClick={() => onOpenTransaction(linkedTransaction)}
                            >
                              Lihat transaksi dan struk
                            </button>
                          )}
                          <div className="task-actions">
                            <button
                              className="secondary-action"
                              onClick={() => {
                                onResolveComplaintTask(complaint.id, "rejected");
                                setPendingTasks((value) => Math.max(0, value - 1));
                              }}
                            >
                              Tolak komplain
                            </button>
                            <button
                              className="solid-action"
                              onClick={() => {
                                onResolveComplaintTask(complaint.id, "accepted");
                                setPendingTasks((value) => Math.max(0, value - 1));
                              }}
                            >
                              Terima komplain
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              {showApprovalTask && (
                <article className={`task-card approval-task ${isApprovalOpen ? "is-open" : ""}`}>
                  <button className="task-summary" onClick={() => setIsApprovalOpen((open) => !open)}>
                    <span>
                      <span className="status-pill">Persetujuan tagihan</span>
                      <strong>Sewa Motor · Rp240.000</strong>
                      <small>Diajukan Bintang Khalifa</small>
                    </span>
                    <span className="task-toggle">
                      <Icon name={isApprovalOpen ? "minus" : "plus"} size={16} />
                    </span>
                  </button>
                  {isApprovalOpen && (
                    <div className="task-review">
                      <button
                        type="button"
                        className="task-image-button"
                        aria-label="Buka foto struk Sewa Motor"
                        onClick={() =>
                          setTaskPhoto({
                            src: "/assets/images/receipt-photo.png",
                            alt: "Foto struk Sewa Motor",
                          })
                        }
                      >
                        <img src="/assets/images/receipt-photo.png" alt="Foto struk Sewa Motor" />
                      </button>
                      <dl>
                        <div>
                          <dt>Penalang</dt>
                          <dd>Bintang Khalifa</dd>
                        </div>
                        <div>
                          <dt>Tanggal</dt>
                          <dd>10 Des 2026</dd>
                        </div>
                        <div>
                          <dt>Tagihan per anggota</dt>
                          <dd className="amount-mono">Rp80.000</dd>
                        </div>
                      </dl>
                      <div className="task-actions">
                        <button
                          className="secondary-action"
                          onClick={() => {
                            setApprovalResolved(true);
                            setPendingTasks((value) => Math.max(0, value - 1));
                            onResolveTask();
                          }}
                        >
                          Tolak
                        </button>
                        <button
                          className="solid-action"
                          onClick={() => {
                            setApprovalResolved(true);
                            setPendingTasks((value) => Math.max(0, value - 1));
                            onResolveTask();
                          }}
                        >
                          Setujui
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              )}
              {showPaymentTasks &&
                pendingPaymentSubmissions.map((payment) => {
                  const isOpen = openPaymentSubmissionId === payment.id;
                  return (
                    <article
                      className={`task-card approval-task ${isOpen ? "is-open" : ""}`}
                      key={payment.id}
                    >
                      <button
                        className="task-summary"
                        onClick={() =>
                          setOpenPaymentSubmissionId((current) =>
                            current === payment.id ? null : payment.id,
                          )
                        }
                      >
                        <span>
                          <span className="status-pill">Pelunasan masuk</span>
                          <strong>
                            {payment.submittedBy} mengirim Rp
                            {payment.amount.toLocaleString("id-ID")}
                          </strong>
                          <small>Menunggu konfirmasi</small>
                        </span>
                        <span className="task-toggle">
                          <Icon name={isOpen ? "minus" : "plus"} size={16} />
                        </span>
                      </button>
                      {isOpen && (
                        <div className="task-review">
                          <button
                            type="button"
                            className="task-image-button"
                            aria-label={`Buka bukti pelunasan dari ${payment.submittedBy}`}
                            onClick={() =>
                              setTaskPhoto({
                                src: payment.imageUrl,
                                alt: `Bukti pelunasan dari ${payment.submittedBy}`,
                              })
                            }
                          >
                            <img
                              className="payment-proof-full"
                              src={payment.imageUrl}
                              alt={`Bukti pelunasan dari ${payment.submittedBy}`}
                            />
                          </button>
                          <dl>
                            <div>
                              <dt>Pengirim</dt>
                              <dd>{payment.submittedBy}</dd>
                            </div>
                            <div>
                              <dt>Penerima</dt>
                              <dd>{payment.recipientName}</dd>
                            </div>
                            <div>
                              <dt>Nominal</dt>
                              <dd className="amount-mono">
                                Rp{payment.amount.toLocaleString("id-ID")}
                              </dd>
                            </div>
                            <div>
                              <dt>Metode</dt>
                              <dd>{payment.method}</dd>
                            </div>
                          </dl>
                          <div className="task-actions">
                            <button
                              className="secondary-action"
                              onClick={() => {
                                setPendingTasks((value) => Math.max(0, value - 1));
                                onResolvePaymentTask(payment.id, "rejected");
                              }}
                            >
                              Tolak
                            </button>
                            <button
                              className="solid-action"
                              onClick={() => {
                                setPendingTasks((value) => Math.max(0, value - 1));
                                onResolvePaymentTask(payment.id, "confirmed");
                              }}
                            >
                              Konfirmasi
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
            </section>
          )}
        </div>
      </div>
      {dialog && (
        <div className="confirm-overlay" role="presentation" onClick={closeDialog}>
          <div
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="confirm-title">
              {dialog.kind === "kick" && "Keluarkan " + dialog.name + "?"}
              {dialog.kind === "owner" && "Jadikan " + dialog.name + " pemilik grup?"}
              {dialog.kind === "leave" && "Keluar dari grup ini?"}
            </h2>
            {dialog.kind === "kick" && (
              <label className="confirm-field">
                <span>Alasan (opsional)</span>
                <input
                  value={dialogReason}
                  maxLength={200}
                  placeholder="Contoh: sudah pindah kos"
                  onChange={(event) => setDialogReason(event.target.value)}
                  autoFocus
                />
              </label>
            )}
            {dialog.kind === "owner" && (
              <p>Kamu tidak lagi menjadi pemilik grup setelah ini.</p>
            )}
            {dialog.kind === "leave" && (
              <p>{group.role === "OWNER" ? "Anda pemilik grup. Alihkan kepemilikan ke anggota lain sebelum keluar." : "Grup ini tidak akan muncul lagi di daftar grupmu."}</p>
            )}
            {actionError && (
              <p className="confirm-error" role="alert">
                {actionError}
              </p>
            )}
            <div className="confirm-actions">
              <button type="button" className="confirm-cancel" disabled={busy} onClick={closeDialog}>
                Batal
              </button>
              <button type="button" className="confirm-ok" disabled={busy || (dialog.kind === "leave" && group.role === "OWNER")} onClick={confirmDialog}>
                {busy
                  ? "Memproses..."
                  : dialog.kind === "kick"
                    ? "Keluarkan"
                    : dialog.kind === "owner"
                      ? "Alihkan"
                      : "Keluar"}
              </button>
            </div>
          </div>
        </div>
      )}
      {taskPhoto && (
        <button
          type="button"
          className="task-photo-lightbox"
          aria-label="Tutup foto"
          onClick={() => setTaskPhoto(null)}
        >
          <img src={taskPhoto.src} alt={taskPhoto.alt} />
          <span>Ketuk di mana saja untuk menutup</span>
        </button>
      )}
    </Page>
  );
}

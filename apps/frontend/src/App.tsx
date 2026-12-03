import { useEffect, useRef, useState } from "react";
import { logout as apiLogout } from "@/api/auth";
import { api, getSession, setUnauthorizedHandler } from "@/api/client";
import { createGroup, joinGroup as joinGroupApi, listGroups } from "@/api/groups";
import type { ApiUser } from "@/types/api";
import { DesktopWelcome, Sidebar } from "@/components/layout";
import {
  currentUser,
  initialGroups,
  initialPaymentSubmissions,
  initialReceiptSubmissions,
  initialTransactionComplaints,
  transactions as initialTransactions,
} from "@/data/mockData";
import AuthPage from "@/features/auth";
import ChatPage from "@/features/chat";
import { GroupDetailPage, GroupFormPage, HomePage } from "@/features/groups";
import PaymentPage from "@/features/payments";
import ProfilePage from "@/features/profile";
import { ReviewPage, TransactionDetailPage, UploadPage } from "@/features/transactions";
import type {
  Group,
  GroupRole,
  GroupTab,
  PaymentDraft,
  PaymentSubmission,
  PushDirection,
  ReceiptSubmission,
  Route,
  Transaction,
  TransactionComplaint,
} from "@/types";
import "./App.css";

export default function App() {
  const [route, setRoute] = useState<Route>(() => (getSession() ? "home" : "auth"));
  const [direction, setDirection] = useState<PushDirection>("none");
  const [transitionKey, setTransitionKey] = useState(0);
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroup, setSelectedGroup] = useState(initialGroups[0]);
  const [userName, setUserName] = useState(currentUser.name);
  const [tab, setTab] = useState<GroupTab>("transaksi");
  const [paymentUploaded, setPaymentUploaded] = useState(false);
  const [receiptVerificationFailed, setReceiptVerificationFailed] = useState(false);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [receiptSubmissions, setReceiptSubmissions] = useState(initialReceiptSubmissions);
  const [transactionRecords, setTransactionRecords] = useState(initialTransactions);
  const [transactionComplaints, setTransactionComplaints] = useState(
    initialTransactionComplaints,
  );
  const [paymentSubmissions, setPaymentSubmissions] = useState(initialPaymentSubmissions);
  const [paymentDraft, setPaymentDraft] = useState<PaymentDraft | null>(null);
  const receiptPreviewUrls = useRef(new Set<string>());
  const [selectedTransaction, setSelectedTransaction] = useState(initialTransactions[0]);
  const [transactionReturn, setTransactionReturn] = useState<Route>("group");

  useEffect(
    () => () => {
      receiptPreviewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    },
    [],
  );

    useEffect(() => {
    setUnauthorizedHandler(() => {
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
      .then((me) => setUserName(me.name))
      .catch(() => {});
    listGroups()
      .then(setGroups)
      .catch(() => {});
  }, [isAuthRoute]);

  function navigate(nextRoute: Route, nextDirection: PushDirection = "left") {
    setDirection(nextDirection);
    setTransitionKey((key) => key + 1);
    setRoute(nextRoute);
  }

  function selectGroup(group: Group) {
    setSelectedGroup(group);
    setTab("transaksi");
    navigate("history", "left");
  }

  function openTransaction(transaction: Transaction, returnTo: Route) {
    setSelectedTransaction(transaction);
    setTransactionReturn(returnTo);
    navigate("transaction", "left");
  }

  function updateTransaction(updatedTransaction: Transaction) {
    setTransactionRecords((current) => {
      if (!current.some((transaction) => transaction.id === updatedTransaction.id)) {
        return [...current, updatedTransaction];
      }
      return current.map((transaction) =>
        transaction.id === updatedTransaction.id ? updatedTransaction : transaction,
      );
    });
    setSelectedTransaction(updatedTransaction);
  }

  function updateMemberRole(memberId: string, role: Exclude<GroupRole, "OWNER">) {
    updateSelectedGroup({
      memberList: selectedGroup.memberList.map((member) =>
        member.id === memberId ? { ...member, role } : member,
      ),
    });
  }

  function updateUserName(nextName: string) {
    const previousName = userName;
    setUserName(nextName);

    const updateGroupMemberName = (group: Group): Group => {
      const memberList = group.memberList.map((member) =>
        member.id === currentUser.id ? { ...member, name: nextName } : member,
      );
      const members =
        memberList.length > 10
          ? `${memberList.length} anggota`
          : memberList.map((member) => member.name.split(" ")[0]).join(", ");
      return { ...group, memberList, members };
    };

    setGroups((current) => current.map(updateGroupMemberName));
    setSelectedGroup((current) => updateGroupMemberName(current));
    const updateSplitNames = (transaction: Transaction): Transaction => ({
      ...transaction,
      splits: transaction.splits.map((split) =>
        split.memberName === previousName ? { ...split, memberName: nextName } : split,
      ),
    });
    setTransactionRecords((current) => current.map(updateSplitNames));
    setSelectedTransaction((current) => updateSplitNames(current));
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
    const fresh = await listGroups();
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
    const fresh = await listGroups();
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

  function logout() {
    void apiLogout();
    setGroups([]);
    setSelectedGroup(initialGroups[0]);
    setUserName(currentUser.name);
    setSelectedTransaction(initialTransactions[0]);
    setTransactionRecords(initialTransactions);
    setTransactionComplaints(initialTransactionComplaints);
    setPaymentSubmissions(initialPaymentSubmissions);
    setPaymentDraft(null);
    setTransactionReturn("group");
    setTab("transaksi");
    setPaymentUploaded(false);
    setReceiptVerificationFailed(false);
    setReceiptPreviewUrl(null);
    receiptPreviewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    receiptPreviewUrls.current.clear();
    setReceiptSubmissions(initialReceiptSubmissions);
    navigate("auth", "down");
  }

  const isWorkspace = [
    "group",
    "upload",
    "review",
    "history",
    "transaction",
    "payment",
    "profile",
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
        onResolveTask={() =>
          updateSelectedGroup({ pendingTasks: Math.max(0, selectedGroup.pendingTasks - 1) })
        }
        receiptSubmissions={receiptSubmissions}
        onResolveReceiptTask={(id, status) => {
          setReceiptSubmissions((current) =>
            current.map((receipt) =>
              receipt.id === id
                ? { ...receipt, status, resolvedBy: userName, resolvedByRole: selectedGroup.role }
                : receipt,
            ),
          );
          updateSelectedGroup({ pendingTasks: Math.max(0, selectedGroup.pendingTasks - 1) });
        }}
        paymentSubmissions={paymentSubmissions}
        onResolvePaymentTask={(id, status) => {
          setPaymentSubmissions((current) =>
            current.map((payment) =>
              payment.id === id
                ? {
                    ...payment,
                    status,
                    resolvedBy: userName,
                    resolvedByRole: selectedGroup.role,
                  }
                : payment,
            ),
          );
          updateSelectedGroup({ pendingTasks: Math.max(0, selectedGroup.pendingTasks - 1) });
        }}
        onResolveComplaintTask={(id, status) => {
          setTransactionComplaints((current) =>
            current.map((complaint) =>
              complaint.id === id
                ? {
                    ...complaint,
                    status,
                    resolvedBy: userName,
                    resolvedByRole: selectedGroup.role,
                  }
                : complaint,
            ),
          );
          updateSelectedGroup({ pendingTasks: Math.max(0, selectedGroup.pendingTasks - 1) });
        }}
      />
    ) : route === "upload" ? (
      <UploadPage
        kind="receipt"
        onBack={() => navigate("history", "right")}
        onContinue={(verificationFailed = false, file) => {
          setReceiptVerificationFailed(verificationFailed);
          if (file) {
            const previewUrl = URL.createObjectURL(file);
            receiptPreviewUrls.current.add(previewUrl);
            setReceiptPreviewUrl(previewUrl);
          }
          navigate("review", "up");
        }}
      />
    ) : route === "review" ? (
      <ReviewPage
        onBack={() => navigate("upload", "down")}
        verificationFailed={receiptVerificationFailed}
        members={selectedGroup.memberList.map((member) => member.name)}
        onConfirm={(receipt) => {
          setReceiptSubmissions((current) => [
            {
              ...receipt,
              id: Date.now(),
              groupId: selectedGroup.id,
              imageUrl: receiptPreviewUrl,
              submittedBy: userName,
              status: "pending",
            },
            ...current,
          ]);
          updateSelectedGroup({ pendingTasks: selectedGroup.pendingTasks + 1 });
          setTab("tugas");
          navigate("group", "right");
        }}
      />
    ) : route === "history" ? (
      <ChatPage
        group={selectedGroup}
        userName={userName}
        receiptSubmissions={receiptSubmissions}
        payments={paymentSubmissions}
        complaints={transactionComplaints}
        transactions={transactionRecords}
        onBack={() => navigate("home", "right")}
        onDetail={() => navigate("group", "left")}
        onAddBill={() => navigate("upload", "left")}
        onAddPayment={() => {
          setPaymentUploaded(false);
          navigate("payment", "left");
        }}
        onOpenTransaction={(transaction) => {
          setTransactionRecords((current) =>
            current.some((item) => item.id === transaction.id) ? current : [...current, transaction],
          );
          openTransaction(transaction, "history");
        }}
      />
    ) : route === "transaction" ? (
      <TransactionDetailPage
        transaction={selectedTransaction}
        canManage={selectedGroup.role === "OWNER" || selectedGroup.role === "ADMIN"}
        onBack={() => navigate(transactionReturn, "right")}
        onPay={() => navigate("payment", "left")}
        onSubmitComplaint={(description) => {
          setTransactionComplaints((current) => [
            {
              id: Date.now(),
              groupId: selectedGroup.id,
              transactionId: selectedTransaction.id,
              description,
              submittedBy: userName,
              status: "pending",
            },
            ...current,
          ]);
          updateSelectedGroup({ pendingTasks: selectedGroup.pendingTasks + 1 });
        }}
        onUpdateTransaction={updateTransaction}
      />
    ) : route === "payment" && !paymentUploaded ? (
      <PaymentPage
        groupName={selectedGroup.name}
        onBack={() => navigate("group", "right")}
        onUpload={(draft) => {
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
        onContinue={(_, file) => {
          if (!file || !paymentDraft) {
            throw new Error("Bukti atau detail pelunasan tidak tersedia.");
          }
          const imageUrl = URL.createObjectURL(file);
          receiptPreviewUrls.current.add(imageUrl);
          setPaymentSubmissions((current) => [
            {
              ...paymentDraft,
              id: Date.now(),
              groupId: selectedGroup.id,
              submittedBy: userName,
              imageUrl,
              status: "pending",
            },
            ...current,
          ]);
          updateSelectedGroup({ pendingTasks: selectedGroup.pendingTasks + 1 });
          setPaymentDraft(null);
          setPaymentUploaded(false);
          navigate("history", "right");
        }}
      />
    ) : (
      <ProfilePage
        name={userName}
        onSaveName={updateUserName}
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
      <GroupFormPage mode="new" onBack={() => navigate("home", "up")} onSave={addGroup} />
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
            />
          )}
          {route === "join" && (
            <GroupFormPage mode="join" onBack={() => navigate("home", "up")} onSave={joinGroup} onNeedMethod={() => navigate("profile", "left")} />
          )}
          {route === "new" && (
            <GroupFormPage mode="new" onBack={() => navigate("home", "up")} onSave={addGroup} />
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

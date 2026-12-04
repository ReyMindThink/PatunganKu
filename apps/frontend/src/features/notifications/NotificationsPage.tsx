import { useEffect, useState } from "react";
import { ApiError } from "@/api/client";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type ApiNotification,
} from "@/api/notifications";
import { Page, PageHeader } from "@/components/layout";
import "./NotificationsPage.css";

const rupiah = (value: unknown) =>
  typeof value === "number" ? `Rp${value.toLocaleString("id-ID")}` : "";

const nameOf = (value: unknown) =>
  value && typeof value === "object" && "name" in value && typeof (value as { name: unknown }).name === "string"
    ? (value as { name: string }).name
    : "";

/** Teks notifikasi. Nilai payload tak tepercaya: hanya dirender sebagai teks biasa. */
export function describeNotification(n: ApiNotification): string {
  const p = n.payload ?? {};
  switch (n.type) {
    case "APPROVAL_REQUEST":
      return `${(typeof p.payerName === "string" && p.payerName) || nameOf(p.requestedBy) || "Anggota"} meminta persetujuan transaksi ${rupiah(p.amount)}.`;
    case "APPROVAL_DECIDED": {
      const result = p.decision ?? p.outcome;
      const outcome = result === "APPROVED" ? "disetujui" : result === "REJECTED" ? "ditolak" : result === "EXPIRED" ? "kedaluwarsa" : "diputuskan";
      return `Transaksi yang kamu ajukan ${outcome}.`;
    }
    case "TRANSACTION_ACTIVE":
      return "Transaksi disetujui dan kini aktif.";
    case "TRANSACTION_REVISED":
      return "Sebuah transaksi dikoreksi setelah komplain diterima; tagihanmu sudah diperbarui.";
    case "TRANSACTION_TAKEN_DOWN":
      return "Sebuah transaksi diturunkan setelah komplain diterima.";
    case "PAYMENT_REQUEST":
      return `Anggota mengirim pelunasan ${rupiah(p.amount)} untuk kamu konfirmasi.`;
    case "PAYMENT_DECIDED":
      return (p.decision ?? p.status) === "CONFIRMED"
        ? "Pelunasanmu dikonfirmasi."
        : (p.decision ?? p.status) === "REJECTED"
          ? "Pelunasanmu ditolak."
          : "Status pelunasanmu berubah.";
    case "COMPLAINT_FILED":
      return "Ada komplain baru pada sebuah transaksi.";
    case "COMPLAINT_DECIDED":
      return "Komplain sudah diputuskan admin.";
    case "MEMBER_JOINED":
      return "Ada anggota baru bergabung.";
    case "MEMBER_LEFT":
      return `${typeof p.name === "string" && p.name ? p.name : "Anggota"} ${p.removed ? "dikeluarkan dari" : "keluar dari"} grup.`;
    case "MEMBERSHIP_CHANGED":
      return p.change === "REMOVED"
        ? "Kamu dikeluarkan dari grup."
        : p.change === "ROLE_CHANGED"
          ? "Perananmu di grup berubah."
          : "Keanggotaanmu di grup berubah.";
    case "GROUP_UPDATED":
      return "Informasi grup diperbarui.";
    default:
      return "Ada pembaruan baru.";
  }
}

export default function NotificationsPage({
  onBack,
  onChanged,
}: {
  onBack: () => void;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<ApiNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listNotifications()
      .then((rows) => !cancelled && setItems(rows))
      .catch((e) => !cancelled && setError(e instanceof ApiError ? e.message : "Gagal memuat notifikasi."));
    return () => {
      cancelled = true;
    };
  }, []);

  async function read(id: number) {
    setItems((rows) => rows?.map((n) => (n.id === id && !n.readAt ? { ...n, readAt: new Date().toISOString() } : n)) ?? rows);
    try {
      await markNotificationRead(id);
      onChanged();
    } catch {
      /* tampilan lokal tetap; sinkron lagi saat dibuka ulang */
    }
  }

  async function readAll() {
    setError(null);
    try {
      await markAllNotificationsRead();
      setItems((rows) => rows?.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })) ?? rows);
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Gagal menandai dibaca.");
    }
  }

  const hasUnread = items?.some((n) => !n.readAt) ?? false;

  return (
    <Page>
      <PageHeader title="Notifikasi" subtitle="Kabar terbaru dari semua grup" onBack={onBack} />
      <section className="page-card notifications">
        {error && <p className="notifications__error" role="alert">{error}</p>}
        {items === null && !error && <p className="notifications__empty">Memuat...</p>}
        {items?.length === 0 && <p className="notifications__empty">Belum ada notifikasi.</p>}
        {hasUnread && (
          <button className="notifications__all" type="button" onClick={() => void readAll()}>
            Tandai semua dibaca
          </button>
        )}
        <ul className="notifications__list">
          {items?.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                className={`notifications__item ${n.readAt ? "" : "is-unread"}`}
                onClick={() => void read(n.id)}
              >
                <span>{describeNotification(n)}</span>
                <time dateTime={n.createdAt}>
                  {new Date(n.createdAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                </time>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </Page>
  );
}

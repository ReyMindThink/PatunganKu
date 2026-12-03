import { useState } from "react";
import Icon from "@/components/ui/Icon";
import { Page, PageHeader } from "@/components/layout";
import type { ReceiptDraft, ReviewPayload } from "@/types";
import "./ReviewPage.css";

type Split = {
  userId: number;
  name: string;
  included: boolean;
  amount: number;
};

type Row = { quantity: string; name: string; unit: string };

const toNumber = (value: string) => Number(value.replace(/\D/g, "")) || 0;
const rowTotal = (row: Row) => Math.max(1, toNumber(row.quantity)) * toNumber(row.unit);

function equalShares(total: number, count: number) {
  const base = Math.floor(total / Math.max(1, count));
  return { base, last: total - base * (Math.max(1, count) - 1) };
}

export default function ReviewPage({
  draft,
  members,
  approvalWarning = null,
  onBack,
  onConfirm,
}: {
  draft: ReceiptDraft;
  members: { id: number; name: string }[];
  approvalWarning?: { title: string; text: string } | null;
  onBack: () => void;
  onConfirm: (payload: ReviewPayload) => Promise<void>;
}) {
  const [transactionName, setTransactionName] = useState(draft.merchant?.trim() || "Belanja");
  const [amountText, setAmountText] = useState(draft.total ? String(draft.total) : "");
  const [rows, setRows] = useState<Row[]>(
    draft.items.map((item) => {
      const qty = Math.max(1, toNumber(item.quantity));
      return { quantity: item.quantity, name: item.name, unit: String(Math.round(item.price / qty)) };
    }),
  );
  const [splitMode, setSplitMode] = useState<"equal" | "custom">("equal");
  const [splits, setSplits] = useState<Split[]>(() =>
    members.map((member) => ({ userId: member.id, name: member.name, included: true, amount: 0 })),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const total = toNumber(amountText);
  const itemsTotal = rows.reduce((sum, row) => sum + rowTotal(row), 0);
  const { base, last } = equalShares(total, members.length);
  const customTotal = splits.reduce((sum, split) => sum + (split.included ? split.amount : 0), 0);
  const remaining = total - customTotal;
  const isSplitValid =
    splitMode === "equal" || (splits.some((split) => split.included) && remaining === 0);
  const canSubmit = !!transactionName.trim() && total > 0 && isSplitValid && !saving;

  function updateSplit(index: number, update: Partial<Split>) {
    setSplits((current) =>
      current.map((split, splitIndex) => (splitIndex === index ? { ...split, ...update } : split)),
    );
  }

  // Total belanja mengikuti jumlah item saat harga/jumlah/penghapusan item berubah, tetapi hanya
  // bila hasilnya lebih dari nol. Menambah baris kosong tidak mengubah total sama sekali, dan total
  // tetap bisa diketik manual (misalnya untuk pajak atau diskon).
  function applyRows(next: Row[], recalc = true) {
    setRows(next);
    if (!recalc) return;
    const sum = next.reduce((acc, row) => acc + rowTotal(row), 0);
    if (sum > 0) setAmountText(String(sum));
  }

  function updateRow(index: number, update: Partial<Row>) {
    applyRows(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...update } : row)));
  }

  async function submit() {
    setError("");
    setSaving(true);
    try {
      const items = rows
        .filter((row) => row.name.trim())
        .map((row) => ({
          name: row.name.trim(),
          qty: Math.max(1, toNumber(row.quantity)),
          subtotal: rowTotal(row),
        }));
      const payload: ReviewPayload =
        splitMode === "custom"
          ? {
              name: transactionName.trim(),
              amount: total,
              mode: "CUSTOM",
              participants: splits
                .filter((split) => split.included && split.amount > 0)
                .map((split) => ({ userId: split.userId, amount: split.amount })),
              items,
            }
          : { name: transactionName.trim(), amount: total, mode: "EQUAL_ALL", items };
      await onConfirm(payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengirim transaksi. Coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page>
      <PageHeader
        title="Periksa hasil baca struk"
        subtitle="Langkah 3 dari 3"
        backLabel="Kembali"
        onBack={onBack}
      />

      <section className="page-card review-card">
        <label className="review-name">
          <span>Nama transaksi</span>
          <input
            value={transactionName}
            maxLength={500}
            onChange={(event) => setTransactionName(event.target.value)}
          />
        </label>
        <p>Periksa nama transaksi, jumlah, dan item sebelum dikirim untuk persetujuan admin</p>

        {draft.failed && (
          <div className="approval-note receipt-verification-note" role="status">
            <strong>Struk belum terverifikasi AI</strong>
            <span>
              {draft.reasonText ?? "AI tidak dapat memastikan struk ini."} Keterangan ini akan
              disertakan pada pengajuan agar admin dapat meninjau struk dengan lebih cermat.
            </span>
          </div>
        )}

        <label className="review-name">
          <span>Total belanja (Rp)</span>
          <input
            className="amount-mono"
            inputMode="numeric"
            value={amountText}
            onChange={(event) => setAmountText(event.target.value.replace(/\D/g, ""))}
            placeholder="0"
          />
        </label>
        {draft.total !== null && draft.total !== total && total > 0 && (
          <div className="approval-note" role="status">
            <strong>Total berbeda dari bacaan AI</strong>
            <span>
              AI membaca Rp{draft.total.toLocaleString("id-ID")}. Admin akan melihat perbedaan ini
              saat meninjau.
            </span>
          </div>
        )}

        <div className="receipt-table editable">
          <div className="receipt-table-head">
            <span aria-hidden="true" />
            <b>Jumlah</b>
            <b>Nama item</b>
            <b>Harga satuan</b>
            <b>Total</b>
          </div>
          {rows.map((row, index) => (
            <div className="receipt-item-row" key={index}>
              <button
                className="receipt-delete-item"
                type="button"
                aria-label={`Hapus item ${row.name || index + 1}`}
                onClick={() => applyRows(rows.filter((_, rowIndex) => rowIndex !== index))}
              >
                <Icon name="trash" size={16} />
              </button>
              <input
                className="amount-mono"
                aria-label={`Jumlah ${row.name}`}
                value={row.quantity}
                onChange={(event) => updateRow(index, { quantity: event.target.value })}
              />
              <input
                aria-label={`Nama item ${index + 1}`}
                value={row.name}
                onChange={(event) => updateRow(index, { name: event.target.value })}
              />
              <input
                className="amount-mono"
                inputMode="numeric"
                aria-label={`Harga satuan ${row.name}`}
                value={row.unit}
                onChange={(event) => updateRow(index, { unit: event.target.value.replace(/\D/g, "") })}
              />
              <input
                className="amount-mono"
                aria-label={`Total ${row.name}`}
                value={rowTotal(row).toLocaleString("id-ID")}
                readOnly
                tabIndex={-1}
              />
            </div>
          ))}
          <button
            className="add-item-button"
            type="button"
            onClick={() => applyRows([...rows, { quantity: "1", name: "", unit: "0" }], false)}
          >
            <Icon name="plus" size={14} />
            <span>Tambah item</span>
          </button>
          <hr className="receipt-divider" />
          <div className="table-total">
            <b>Total belanja</b>
            <strong className="amount-mono">Rp{total.toLocaleString("id-ID")}</strong>
          </div>
          {rows.length > 0 && itemsTotal !== total && (
            <small className="items-difference">
              Jumlah item Rp{itemsTotal.toLocaleString("id-ID")}. Selisihnya bisa berupa pajak,
              diskon, atau pembulatan. Tagihan dibagi dari total belanja di atas.
            </small>
          )}
        </div>

        <section className="split-editor">
          <div className="split-editor-heading">
            <div>
              <strong>Pembagian tagihan</strong>
              <span>Pilih anggota dan tentukan nominal yang ditagihkan</span>
            </div>
            <div className="split-mode">
              <button
                className={splitMode === "equal" ? "active" : ""}
                type="button"
                onClick={() => setSplitMode("equal")}
              >
                Bagi rata
              </button>
              <button
                className={splitMode === "custom" ? "active" : ""}
                type="button"
                onClick={() => setSplitMode("custom")}
              >
                Atur manual
              </button>
            </div>
          </div>

          {splitMode === "equal" ? (
            <div className="split-summary">
              <span>Dibagi rata ke {members.length} anggota</span>
              <strong className="amount-mono">
                Rp{base.toLocaleString("id-ID")}
                {last !== base ? `, satu orang Rp${last.toLocaleString("id-ID")}` : ""} / orang
              </strong>
            </div>
          ) : (
            <>
              <div className="custom-splits">
                {splits.map((split, index) => (
                  <div className={!split.included ? "is-excluded" : ""} key={split.userId}>
                    <label>
                      <input
                        type="checkbox"
                        checked={split.included}
                        onChange={(event) => updateSplit(index, { included: event.target.checked })}
                      />
                      <span>{split.name}</span>
                    </label>
                    <span className="split-amount amount-mono">
                      Rp
                      <input
                        type="number"
                        min={0}
                        max={total}
                        disabled={!split.included}
                        value={split.amount}
                        onChange={(event) =>
                          updateSplit(index, { amount: Math.floor(Number(event.target.value)) || 0 })
                        }
                      />
                    </span>
                  </div>
                ))}
              </div>
              <div className={`split-validation ${remaining === 0 ? "is-valid" : "is-error"}`}>
                <span>Total pembagian</span>
                <strong className="amount-mono">Rp{customTotal.toLocaleString("id-ID")}</strong>
                <small>
                  {remaining === 0
                    ? "Jumlah pembagian sesuai total belanja"
                    : remaining > 0
                      ? `Masih kurang Rp${remaining.toLocaleString("id-ID")}`
                      : `Melebihi total Rp${Math.abs(remaining).toLocaleString("id-ID")}`}
                </small>
              </div>
            </>
          )}
        </section>

        {approvalWarning && (
          <div className="approval-note approval-note--warn" role="alert">
            <strong>{approvalWarning.title}</strong>
            <span>{approvalWarning.text}</span>
          </div>
        )}

        <div className="approval-note">
          <strong>Menunggu persetujuan</strong>
          <span>Setelah dikirim, pemilik atau admin grup akan meninjau tagihan ini</span>
        </div>

        {error && (
          <div className="upload-error" role="alert">
            <strong>Transaksi belum terkirim</strong>
            <span>{error}</span>
          </div>
        )}

        <button className="primary-button" disabled={!canSubmit} onClick={() => void submit()}>
          {saving ? "Mengirim..." : "Kirim ke admin"}
        </button>
        <button className="plain-button" disabled={saving} onClick={onBack}>
          Ganti foto struk
        </button>
      </section>
    </Page>
  );
}

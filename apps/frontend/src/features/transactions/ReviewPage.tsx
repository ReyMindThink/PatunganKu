import { useState } from "react";
import Icon from "@/components/ui/Icon";
import { Page, PageHeader } from "@/components/layout";
import { extractedItems } from "@/data/mockData";
import type { ReceiptSubmission, TransactionSplit } from "@/types";
import "./ReviewPage.css";

const RECEIPT_TOTAL = 304000;

type Split = {
  name: string;
  included: boolean;
  amount: number;
};

export default function ReviewPage({
  onBack,
  onConfirm,
  verificationFailed,
  members,
}: {
  onBack: () => void;
  onConfirm: (
    submission: Pick<
      ReceiptSubmission,
      "name" | "amount" | "memberNames" | "splits" | "verificationFailed"
    >,
  ) => void;
  verificationFailed: boolean;
  members: string[];
}) {
  const [transactionName, setTransactionName] = useState("Pizza Pora");
  const [items, setItems] = useState(
    extractedItems.map(([quantity, name, price]) => ({ quantity, name, price })),
  );
  const [splitMode, setSplitMode] = useState<"equal" | "custom">("equal");
  const [splits, setSplits] = useState<Split[]>(() => {
    const equalShare = Math.floor(RECEIPT_TOTAL / Math.max(1, members.length));
    return members.map((name, index) => ({
      name,
      included: true,
      amount:
        index === members.length - 1
          ? RECEIPT_TOTAL - equalShare * (members.length - 1)
          : equalShare,
    }));
  });

  const customTotal = splits.reduce(
    (total, split) => total + (split.included ? split.amount : 0),
    0,
  );
  const remaining = RECEIPT_TOTAL - customTotal;
  const isSplitValid =
    splitMode === "equal" || (splits.some((split) => split.included) && remaining === 0);

  function updateSplit(index: number, update: Partial<Split>) {
    setSplits((current) =>
      current.map((split, splitIndex) =>
        splitIndex === index ? { ...split, ...update } : split,
      ),
    );
  }

  function getSubmittedSplits(): TransactionSplit[] {
    if (splitMode === "custom") {
      return splits
        .filter((split) => split.included)
        .map((split) => ({ memberName: split.name, amount: split.amount }));
    }

    const equalShare = Math.floor(RECEIPT_TOTAL / Math.max(1, members.length));
    return members.map((memberName, index) => ({
      memberName,
      amount:
        index === members.length - 1
          ? RECEIPT_TOTAL - equalShare * (members.length - 1)
          : equalShare,
    }));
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

        {verificationFailed && (
          <div className="approval-note receipt-verification-note" role="status">
            <strong>Struk belum terverifikasi AI</strong>
            <span>
              Keterangan ini akan disertakan pada pengajuan agar admin dapat meninjau struk dengan
              lebih cermat.
            </span>
          </div>
        )}

        <div className="receipt-table editable">
          <div className="receipt-table-head">
            <span aria-hidden="true" />
            <b>Jumlah</b>
            <b>Nama item</b>
            <b>Total</b>
          </div>
          {items.map((item, index) => (
            <div className="receipt-item-row" key={`${item.name}-${index}`}>
              <button
                className="receipt-delete-item"
                type="button"
                aria-label={`Hapus item ${item.name || index + 1}`}
                onClick={() =>
                  setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))
                }
              >
                <Icon name="trash" size={16} />
              </button>
              <input
                className="amount-mono"
                aria-label={`Jumlah ${item.name}`}
                value={item.quantity}
                onChange={(event) =>
                  setItems((current) =>
                    current.map((value, itemIndex) =>
                      itemIndex === index ? { ...value, quantity: event.target.value } : value,
                    ),
                  )
                }
              />
              <input
                aria-label={`Nama item ${index + 1}`}
                value={item.name}
                onChange={(event) =>
                  setItems((current) =>
                    current.map((value, itemIndex) =>
                      itemIndex === index ? { ...value, name: event.target.value } : value,
                    ),
                  )
                }
              />
              <input
                className="amount-mono"
                aria-label={`Harga ${item.name}`}
                value={item.price}
                onChange={(event) =>
                  setItems((current) =>
                    current.map((value, itemIndex) =>
                      itemIndex === index ? { ...value, price: event.target.value } : value,
                    ),
                  )
                }
              />
            </div>
          ))}
          <button
            className="add-item-button"
            type="button"
            onClick={() =>
              setItems((current) => [
                ...current,
                { quantity: "1", name: "Item baru", price: "Rp0" },
              ])
            }
          >
            <Icon name="plus" size={14} />
            <span>Tambah item</span>
          </button>
          <hr className="receipt-divider" />
          <div className="table-total">
            <b>Total belanja</b>
            <strong className="amount-mono">Rp304.000</strong>
          </div>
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
                Rp
                {Math.floor(RECEIPT_TOTAL / Math.max(1, members.length)).toLocaleString("id-ID")}{" "}
                / orang
              </strong>
            </div>
          ) : (
            <>
              <div className="custom-splits">
                {splits.map((split, index) => (
                  <div className={!split.included ? "is-excluded" : ""} key={split.name}>
                    <label>
                      <input
                        type="checkbox"
                        checked={split.included}
                        onChange={(event) =>
                          updateSplit(index, { included: event.target.checked })
                        }
                      />
                      <span>{split.name}</span>
                    </label>
                    <span className="split-amount amount-mono">
                      Rp
                      <input
                        type="number"
                        min={0}
                        max={RECEIPT_TOTAL}
                        disabled={!split.included}
                        value={split.amount}
                        onChange={(event) =>
                          updateSplit(index, { amount: Number(event.target.value) || 0 })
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

        <div className="approval-note">
          <strong>Menunggu persetujuan</strong>
          <span>Setelah dikirim, pemilik atau admin grup akan meninjau tagihan ini</span>
        </div>

        <button
          className="primary-button"
          disabled={!transactionName.trim() || !isSplitValid}
          onClick={() => {
            const submittedSplits = getSubmittedSplits();
            onConfirm({
              name: transactionName.trim(),
              amount: RECEIPT_TOTAL,
              memberNames: submittedSplits.map((split) => split.memberName),
              splits: submittedSplits,
              verificationFailed,
            });
          }}
        >
          Kirim ke admin
        </button>
        <button className="plain-button" onClick={onBack}>
          Ganti foto struk
        </button>
      </section>
    </Page>
  );
}

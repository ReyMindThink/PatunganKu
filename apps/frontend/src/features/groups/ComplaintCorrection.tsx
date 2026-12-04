import { useEffect, useMemo, useState } from "react";
import { getTransaction, type ApiTransaction } from "@/api/transactions";
import type { ComplaintCorrection } from "@/api/complaints";

// Panel koreksi untuk admin yang akan menerima komplain: nominal, nama, dan pembagian struk dapat
// diperbaiki langsung. Panel melaporkan koreksi (atau null bila belum ada yang berubah) ke induk.
export default function ComplaintCorrectionPanel({
  groupId,
  transactionId,
  onChange,
}: {
  groupId: number;
  transactionId: number;
  onChange: (correction: ComplaintCorrection | null) => void;
}) {
  const [detail, setDetail] = useState<ApiTransaction | null>(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [manual, setManual] = useState(false);
  const [parts, setParts] = useState<Record<number, string>>({});

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setFailed(false);
    getTransaction(groupId, transactionId)
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        setName(data.description);
        setAmount(String(data.amount));
        setManual(data.mode === "CUSTOM");
        setParts(Object.fromEntries((data.participants ?? []).map((p) => [p.user.id, String(p.amount)])));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, transactionId]);

  const original = detail?.participants ?? [];
  const nominal = Number(amount.replace(/\D/g, "")) || 0;
  const sum = original.reduce((acc, p) => acc + (Number(parts[p.user.id]) || 0), 0);
  const splitError = manual && nominal > 0 && sum !== nominal;

  const correction = useMemo<ComplaintCorrection | null>(() => {
    if (!detail || nominal < 1) return null;
    const result: ComplaintCorrection = {};
    if (name.trim() && name.trim() !== detail.description) result.description = name.trim();
    if (nominal !== detail.amount) result.amount = nominal;
    if (manual) {
      const next = original.map((p) => ({ userId: p.user.id, amount: Number(parts[p.user.id]) || 0 })).filter((p) => p.amount > 0);
      const changed =
        detail.mode !== "CUSTOM" ||
        original.some((p) => (Number(parts[p.user.id]) || 0) !== p.amount);
      if (changed && sum === nominal && next.length > 0) result.participants = next;
    }
    return Object.keys(result).length > 0 ? result : null;
  }, [detail, name, nominal, manual, parts, original, sum]);

  useEffect(() => {
    onChange(splitError ? null : correction);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [correction, splitError]);

  if (failed) return <p className="complaint-correction-note">Rincian transaksi tidak dapat dimuat; komplain hanya dapat diterima dengan membatalkan transaksi.</p>;
  if (!detail) return <p className="complaint-correction-note">Memuat rincian transaksi…</p>;

  return (
    <div className="complaint-correction">
      <strong>Koreksi transaksi (opsional)</strong>
      <p className="complaint-correction-note">
        Ubah data yang salah, lalu terima komplain: tagihan lama dibalik dan tagihan baru langsung berlaku untuk semua anggota.
        Tanpa koreksi, komplain yang diterima membatalkan transaksi.
      </p>
      <label>
        <span>Nama transaksi</span>
        <input value={name} maxLength={500} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        <span>Nominal (Rp)</span>
        <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />
      </label>
      {original.length > 0 && (
        <label className="complaint-correction-toggle">
          <input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />
          <span>Atur pembagian per anggota</span>
        </label>
      )}
      {manual &&
        original.map((p) => (
          <label key={p.user.id} className="complaint-correction-row">
            <span>{p.user.name}</span>
            <input
              inputMode="numeric"
              value={parts[p.user.id] ?? "0"}
              onChange={(e) => setParts((cur) => ({ ...cur, [p.user.id]: e.target.value.replace(/\D/g, "") }))}
            />
          </label>
        ))}
      {splitError && (
        <p className="complaint-correction-error" role="alert">
          Jumlah bagian (Rp{sum.toLocaleString("id-ID")}) harus sama dengan nominal (Rp{nominal.toLocaleString("id-ID")}).
        </p>
      )}
      {!manual && correction && <p className="complaint-correction-note">Pembagian dihitung ulang rata di antara peserta semula.</p>}
    </div>
  );
}

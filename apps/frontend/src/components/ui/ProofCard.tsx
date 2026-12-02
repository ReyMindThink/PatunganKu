import "./ProofCard.css";

/** "Transfer berhasil" receipt used in the chat timeline and in the payment approval task. */
export default function ProofCard({
  amount,
  paidAt = "12 Des 2026 · 12.08 WIB",
  recipient,
  account,
}: {
  amount: string;
  paidAt?: string;
  recipient: string;
  account: string;
}) {
  return (
    <div className="proof-card">
      <span className="proof-badge">Transfer berhasil</span>
      <strong className="amount-mono">{amount}</strong>
      <small>{paidAt}</small>
      <hr className="receipt-divider" />
      <p>{recipient}</p>
      <b className="amount-mono">{account}</b>
    </div>
  );
}

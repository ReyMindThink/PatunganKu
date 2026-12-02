import "./Receipt.css";
import { receiptItems, receiptTotal } from "@/data/mockData";

function Rule({ double = false }: { double?: boolean }) {
  return (
    <div className={`receipt__rule ${double ? "receipt__rule--double" : ""}`}>
      <img src="/assets/auth/receipt-line.svg" alt="" />
      {double && <img src="/assets/auth/receipt-line.svg" alt="" />}
    </div>
  );
}

/**
 * Decorative yellow receipt. It is laid out from the bottom up, so when the auth page
 * needs more room for the form the top of the receipt is simply clipped.
 */
export default function Receipt() {
  return (
    <div className="receipt" aria-hidden="true">
      <img className="receipt__paper" src="/assets/auth/receipt.svg" alt="" />
      <div className="receipt__body">
        <ul className="receipt__items">
          {receiptItems.map(([quantity, name, price]) => (
            <li className="receipt__row" key={name}>
              <span>{quantity}</span>
              <span>{name}</span>
              <span>{price}</span>
            </li>
          ))}
        </ul>
        <Rule double />
        <div className="receipt__total">
          <span>TOTAL:</span>
          <strong>{receiptTotal}</strong>
        </div>
        <Rule />
        <img className="receipt__barcode" src="/assets/auth/barcode.svg" alt="" />
        <Rule double />
      </div>
    </div>
  );
}

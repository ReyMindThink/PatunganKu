import Icon from "./Icon";
import "./RoundButton.css";

export default function RoundButton({
  type,
  label,
  onClick,
}: {
  type: "plus" | "back";
  label: string;
  onClick: () => void;
}) {
  return (
    <button className="round-icon" type="button" aria-label={label} onClick={onClick}>
      <Icon name={type === "plus" ? "plus" : "arrow-left"} size={18} />
    </button>
  );
}

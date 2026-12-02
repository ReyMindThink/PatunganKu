import "./Field.css";
import Icon, { type IconName } from "./Icon";

export default function Field({
  icon,
  label,
  name,
  placeholder,
  type = "text",
  required = true,
}: {
  icon: IconName;
  label: string;
  name: string;
  placeholder: string;
  type?: "email" | "password" | "text";
  required?: boolean;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <span className="input-shell">
        <span className="input-icon">
          <Icon name={icon} size={16} />
        </span>
        <input name={name} placeholder={placeholder} type={type} required={required} />
      </span>
    </label>
  );
}

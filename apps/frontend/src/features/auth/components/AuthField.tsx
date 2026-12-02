type AuthFieldIcon = "user" | "email" | "lock";

export default function AuthField({
  icon,
  label,
  name,
  placeholder,
  type = "text",
}: {
  icon: AuthFieldIcon;
  label: string;
  name: string;
  placeholder: string;
  type?: "text" | "email" | "password";
}) {
  return (
    <label className="auth-field">
      <span className="auth-field__label">{label}</span>
      <span className="auth-field__box">
        <img src={`/assets/auth/${icon}-icon.svg`} alt="" />
        <input name={name} type={type} placeholder={placeholder} required />
      </span>
    </label>
  );
}

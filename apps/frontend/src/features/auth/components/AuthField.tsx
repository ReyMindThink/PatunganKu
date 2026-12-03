type AuthFieldIcon = "user" | "email" | "lock";

export default function AuthField({
  icon,
  label,
  name,
  placeholder,
  type = "text",
  error,
}: {
  icon: AuthFieldIcon;
  label: string;
  name: string;
  placeholder: string;
  type?: "text" | "email" | "password";
  error?: string;
}) {
  return (
    <label className="auth-field">
      <span className="auth-field__label">{label}</span>
      <span className="auth-field__box">
        <img src={`/assets/auth/${icon}-icon.svg`} alt="" />
        <input name={name} type={type} placeholder={placeholder} required aria-invalid={!!error} />
      </span>
      {error && (
        <span className="auth-field__error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}
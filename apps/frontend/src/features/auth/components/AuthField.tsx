import { useState } from "react";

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
  const [visible, setVisible] = useState(false);
  const isPassword = type === "password";
  return (
    <label className="auth-field">
      <span className="auth-field__label">{label}</span>
      <span className="auth-field__box">
        <img src={`/assets/auth/${icon}-icon.svg`} alt="" />
        <input
          name={name}
          type={isPassword && visible ? "text" : type}
          placeholder={placeholder}
          required
          aria-invalid={!!error}
        />
        {isPassword && (
          <button
            className="auth-field__toggle"
            type="button"
            aria-label={visible ? "Sembunyikan password" : "Tampilkan password"}
            aria-pressed={visible}
            onClick={() => setVisible((value) => !value)}
          >
            {visible ? "Sembunyikan" : "Lihat"}
          </button>
        )}
      </span>
      {error && (
        <span className="auth-field__error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}
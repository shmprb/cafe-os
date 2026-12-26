"use client";

import { Eye, EyeOff } from "lucide-react";
import { useId, useState } from "react";

export function PasswordField({
  label = "Password",
  newPassword = false,
  placeholder = "Password",
}: {
  label?: string;
  newPassword?: boolean;
  placeholder?: string;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="auth-password">
        <input id={id} className="control" name="password" type={visible ? "text" : "password"} placeholder={placeholder} autoComplete={newPassword ? "new-password" : "current-password"} aria-describedby={newPassword ? id + "-hint" : undefined} minLength={newPassword ? 10 : undefined} maxLength={72} required />
        <button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
        </button>
      </div>
      {newPassword && <small id={id + "-hint"}>At least 10 characters, but longer is better</small>}
    </div>
  );
}

export function CodeField({ label = "6-digit code" }: { label?: string }) {
  return (
    <label className="field">
      {label}
      <input className="control auth-code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required />
    </label>
  );
}

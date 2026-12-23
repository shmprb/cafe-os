export type AuthErrorContext = "code" | "recovery" | "invite" | "mfa";

export function recoveryNeedsMfa(input: {
  aal?: string | null;
  role?: string | null;
  verifiedTotp: boolean;
  checked: boolean;
}) {
  if (input.aal === "aal2") return false;
  if (!input.checked) return true;
  return input.verifiedTotp || input.role === "owner";
}

function looksLikeCodeFailure(message: string) {
  return /expired|otp|token|verification code|one-time|email link|invalid[^.]*(?:code|totp)|(?:code|totp)[^.]*invalid/i.test(
    message,
  );
}

export function authFailureMessage(message: string, context: AuthErrorContext = "code") {
  const text = message.trim() || "Verification failed.";
  if (!looksLikeCodeFailure(text)) return text;
  if (context === "recovery") {
    return "That code is invalid or has expired. Check the email address and request a fresh code. If you lost your authenticator, ask the café owner or operator to verify your identity and arrange a replacement. Never share codes or setup keys.";
  }
  if (context === "invite") {
    return "That invitation code is invalid or has expired. Check the invitation email address and request a replacement invitation from the café owner or operator who issued it.";
  }
  if (context === "mfa") {
    return "That authenticator code is invalid or has expired. Wait for the next code and try again. If you lost your authenticator device, ask the café owner or operator to verify your identity and arrange a replacement. Never share codes or setup keys.";
  }
  return "That code is invalid or has expired. Check the email address and request a fresh code. Codes expire and can only be used once.";
}

export function invitationFailureMessage(message: string) {
  const text = message.trim() || "This invitation could not be used.";
  if (/replacement invitation/i.test(text)) return text;
  if (/invit|expired/i.test(text))
    return `${text} Ask the café owner or operator who issued it for a replacement invitation.`;
  return text;
}

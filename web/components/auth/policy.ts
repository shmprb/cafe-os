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
    return "That code is wrong or has expired. Check the email address, then request a new code. If you have lost your authenticator, contact Maître so we can confirm who you are. Never share codes or setup keys.";
  }
  if (context === "invite") {
    return "That code is wrong or has expired. Check the email address, then request a new code. If your invitation has expired, ask the restaurant owner or Maître for a replacement invitation.";
  }
  if (context === "mfa") {
    return "That authenticator code is wrong or has expired. Wait for the next code and enter it. If you have lost your authenticator, contact Maître so we can confirm who you are. Never share codes or setup keys.";
  }
  return "That code is wrong or has expired. Check the email address, then request a new code. Each code works once.";
}

/** Plain wording for account errors. Never says whether an email address has an account. */
export function credentialFailureMessage(message: string) {
  const text = message.trim();
  const wait = text.match(/only request this (?:after|once every) (\d+) seconds/i)?.[1];
  if (wait) return `Wait ${wait} seconds, then try again.`;
  if (/rate limit|too many/i.test(text)) return "Too many attempts. Wait a few minutes, then try again.";
  if (/invalid login credentials/i.test(text)) return "The email address or password is wrong. Check both and try again.";
  if (/signups not allowed/i.test(text)) return "We could not send a code to this email address. Check it, or sign in with your password.";
  if (/already (?:been )?registered/i.test(text)) return "We could not create an account with this email address. If it is yours, sign in or reset your password.";
  if (/session (?:is )?missing|session.*not found|jwt/i.test(text)) return "Your sign-in has ended. Sign in again.";
  if (/email not confirmed/i.test(text)) return "This email address is not confirmed yet. Sign in with an emailed code to confirm it.";
  if (/different from the old password/i.test(text)) return "Choose a password you are not using now.";
  if (/fetch|network/i.test(text)) return "Could not reach Maître. Check your connection and try again.";
  return text || "Could not complete this step. Try again.";
}

export function invitationFailureMessage(message: string) {
  const text = message.trim() || "This invitation could not be used.";
  if (/replacement invitation/i.test(text)) return text;
  if (/invit|expired/i.test(text))
    return `${text} Ask the restaurant owner or Maître for a replacement invitation.`;
  return text;
}

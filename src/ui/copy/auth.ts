import { waitText } from "@/lib/format";
import type { AuthError, AuthErrorCode } from "@/lib/identity/types";
import type { FieldErrorCode } from "@/lib/validate/credentials";
import type { WorldRoomId } from "@/lib/sprites/small-world-scenes";

/** English strings for the sign-in surface (D36). Strings that take values are small functions. */
export const authCopy = {
  brand: "simap",
  pageTitle: "Sign in",
  checking: "Checking your session...",
  turnstileLabel: "Security check",
  fields: {
    email: "Email",
    password: "Password",
    confirmPassword: "Confirm password",
    newPassword: "New password",
    showPassword: "Show password",
  },
  fieldErrors: {
    required: "Enter this information.",
    invalid: "Enter a valid email address.",
    tooShort: "The password is too short.",
    tooLong: "The password is too long.",
    mismatch: "The passwords do not match.",
  } satisfies Record<FieldErrorCode, string>,
  signIn: {
    title: "Sign in",
    submit: "Sign in",
    submitting: "Signing in...",
    signedOut: "You are signed out.",
    logoutUnconfirmed:
      "You are signed out of simap in this browser, but Identity did not confirm the sign-out. On a shared computer, sign in and out again when you are online.",
    toSignUp: "Create an account",
    forgot: "Forgot password",
    accountsLabel: "Accounts signed in on this browser",
    continueAs: (email: string) => `Continue as ${email}`,
    continuing: "Signing in...",
    otherAccount: "or sign in with another account",
  },
  world: {
    tagline: "A little world of better work",
    eyebrow: "Not just a workplace. Your place.",
    headlineLead: "A small world.",
    headlineEm: "A better workday.",
    subline: "Find your people. Pick your spot. Feel at home.",
    portalTitle: "Your workspace portal",
    introEyebrow: "Player, ready?",
    introHeading: "Come on in.",
    rooms: {
      focus: "The focus studio",
      meeting: "Good ideas live here",
      lounge: "The slow corner",
      cafe: "Coffee & connection",
    } satisfies Record<WorldRoomId, string>,
    notes: ["Your next great day starts with a little hello", "Big ideas. Small pixels."],
    footer: [
      "© 2026 simap. Make room for you.",
      "Small pixels. Real connections.",
      "Made for a better workday.",
    ],
  },
  join: {
    title: "Join simap",
    body: "Your account has not used simap yet. Press the button below to join.",
    continue: (email: string) => `Continue as ${email}`,
    joining: "Joining...",
    pending: "Your request to join simap is waiting for approval.",
    otherAccount: "Use another account",
  },
  unverified: {
    title: "Verify your email",
    body: (email: string | null) =>
      email
        ? `${email} is not verified yet. Open the link in the email we sent you, then come back here.`
        : "Your email is not verified yet. Open the link in the email we sent you, then come back here.",
    checkAgain: "Check again",
    resend: "Resend email",
    resending: "Sending...",
    resent: "We sent a new link. Check your inbox.",
    otherAccount: "Use another account",
  },
  signUp: {
    pageTitle: "Create an account",
    title: "Create an account",
    submit: "Create account",
    submitting: "Creating account...",
    sent: (email: string) =>
      `Check your inbox at ${email}. Open the link in the email to verify your address.`,
    toSignIn: "Back to sign in",
  },
  forgot: {
    pageTitle: "Forgot password",
    title: "Forgot password",
    body: "Enter your email address and we will send you a link to choose a new password.",
    submit: "Send link",
    submitting: "Sending...",
    sent: "If an account exists for this address, we sent a link.",
    toSignIn: "Back to sign in",
  },
  verify: {
    pageTitle: "Verify email",
    title: "Verify your email",
    body: "Press the button to verify your email address.",
    submit: "Verify my email",
    submitting: "Verifying...",
    verified: "Email verified.",
    continue: "Continue",
    invalid: "This link no longer works. Sign in to get a new one.",
    toSignIn: "Sign in",
  },
  reset: {
    pageTitle: "Reset password",
    title: "Choose a new password",
    submit: "Change password",
    submitting: "Changing password...",
    done: "Password changed. Sign in with your new password.",
    invalid: "This link is not valid or has expired.",
    newLink: "Get a new link",
    toSignIn: "Sign in",
  },
  linkChecking: "Checking your link...",
  noAccess: { title: "No access" },
  maintenance: {
    title: "Under maintenance",
    body: "This organization is under maintenance. Only admins can use it right now. Try again later.",
    switchOrg: "Switch organization",
  },
  retry: { title: "Cannot continue", button: "Try again" },
  actions: { signOut: "Sign out" },
  errors: {
    invalid_credentials: "Email or password is incorrect.",
    email_unverified: "Your email is not verified yet. Open the link in the email we sent you.",
    not_member: "This account is not allowed to use simap.",
    join_closed: "simap is not accepting new members right now.",
    join_rejected: "Your request to join simap was declined.",
    join_queue_full: "Too many requests are waiting. Try again later.",
    join_unavailable: "Joining simap is not possible right now. Contact the operator.",
    session_invalid: "Your session has expired. Sign in again.",
    turnstile_required: "Complete the security check below, then try again.",
    turnstile_failed: "The security check failed. Try again.",
    rate_limited: (wait: string) => `Too many attempts. Try again in ${wait}.`,
    network: "Cannot reach the server. Check your connection and try again.",
    email_taken: "This email is already in use.",
    weak_password: "The password is not strong enough.",
    validation_error: "Some of the information is not valid. Check it and try again.",
    token_invalid: "This link is not valid or has expired.",
    email_already_verified: "Your email is already verified. You can sign in.",
    org_access_denied: "You no longer have access to that organization.",
    org_invite_forbidden: "You are not allowed to invite people to this organization.",
    invite_role_forbidden: "You can't invite someone with this role.",
    invitation_limit_reached: "The invitation limit is reached for now. Try again later.",
    org_invite_unavailable:
      "Invitations are not available for simap right now. Contact the operator.",
    invitation_email_mismatch:
      "This invitation was sent to a different email address. Sign in with the invited address.",
    unknown_role: "This role is not available. Reload the page and try again.",
    org_remove_member_forbidden: "You are not allowed to remove people from this organization.",
    self_removal_forbidden: "You can't remove yourself from the organization.",
    member_outranks_caller: "This person has a higher role than you, so you can't remove them.",
    org_member_remove_unavailable:
      "Removing members isn't set up for simap yet. Contact the operator.",
    last_org_owner: "This person is the organization's last owner and can't be removed.",
    member_not_found: "This person is no longer in the organization.",
    origin_not_allowed:
      "This simap address isn't registered with mmlabs Identity. Contact the operator.",
    no_access:
      "This account has no access to simap. Sign in with another account or try again later.",
    unknown: "Something went wrong. Try again later.",
  } satisfies Record<AuthErrorCode, string | ((wait: string) => string)>,
  weak: {
    too_short: "The password is too short.",
    too_common: "This password is too common. Choose another one.",
  },
} as const;

/** The user-facing message for an auth error. Never includes server text or the typed email. */
export function authErrorMessage(error: AuthError): string {
  const e = authCopy.errors;
  const code: AuthErrorCode =
    typeof error.code === "string" && Object.prototype.hasOwnProperty.call(e, error.code)
      ? error.code
      : "unknown";
  if (code === "rate_limited") return e.rate_limited(waitText(error.retryAfterSeconds ?? NaN));
  if (code === "weak_password") {
    const parts = (Array.isArray(error.reasons) ? error.reasons : [])
      .filter((r) => r === "too_short" || r === "too_common")
      .map((r) => authCopy.weak[r]);
    return parts.length ? parts.join(" ") : e.weak_password;
  }
  return e[code] as string;
}

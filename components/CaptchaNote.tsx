import { captchaOn } from "@/lib/captcha/client";

/** The notice Google asks for wherever reCAPTCHA is used without its badge. */
export function CaptchaNote({ className = "" }: { className?: string }) {
  if (!captchaOn) return null;
  const link = "underline underline-offset-2 hover:text-foreground";
  return (
    <p className={`${className.includes("text-[") ? "" : "text-xs "}text-muted-foreground ${className}`}>
      Protected by reCAPTCHA. Google&apos;s{" "}
      <a className={link} href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Privacy Policy</a> and{" "}
      <a className={link} href="https://policies.google.com/terms" target="_blank" rel="noreferrer">Terms</a> apply.
    </p>
  );
}

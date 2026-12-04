"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";

export function AccountView({ initialEmail }: { initialEmail: string }) {
  const router = useRouter();
  const { locale } = useI18n();
  const [email, setEmail] = useState(initialEmail);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [emailSaving, setEmailSaving] = useState(false);
  const [passwordChanging, setPasswordChanging] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const label = (fr: string, ar: string) => locale === "ar" ? ar : fr;

  async function saveEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? label("Modification de l’adresse e-mail impossible.", "تعذر تعديل البريد الإلكتروني."));
      setEmail(body.data.email);
      setMessage(label("Adresse e-mail mise à jour. Utilisez-la lors de votre prochaine connexion.", "تم تحديث البريد الإلكتروني. استخدمه عند تسجيل الدخول القادم."));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : label("Modification de l’adresse e-mail impossible.", "تعذر تعديل البريد الإلكتروني."));
    } finally {
      setEmailSaving(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (newPassword.length < 6) {
      setError(label("Le nouveau mot de passe doit contenir au moins 6 caractères.", "يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل."));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(label("Les deux nouveaux mots de passe ne correspondent pas.", "كلمتا المرور الجديدتان غير متطابقتين."));
      return;
    }

    setPasswordChanging(true);
    try {
      const response = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? label("Modification du mot de passe impossible.", "تعذر تغيير كلمة المرور."));
      setMessage(body.message ?? label("Mot de passe modifié. Reconnectez-vous avec le nouveau mot de passe.", "تم تغيير كلمة المرور. أعد تسجيل الدخول باستخدام كلمة المرور الجديدة."));
      window.setTimeout(() => router.replace("/login"), 1200);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : label("Modification du mot de passe impossible.", "تعذر تغيير كلمة المرور."));
    } finally {
      setPasswordChanging(false);
    }
  }

  const inputClass = "mt-1 block w-full rounded-lg border border-line px-3 py-2.5 text-sm outline-none focus:border-accent";

  return <div className="mx-auto max-w-3xl space-y-5">
    <header>
      <h1 className="text-2xl font-bold tracking-tight text-ink">{label("Mon compte", "حسابي")}</h1>
      <p className="mt-1 text-sm text-slate-500">{label("Gérez votre adresse e-mail et votre mot de passe.", "إدارة بريدك الإلكتروني وكلمة المرور.")}</p>
    </header>
    {message && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</p>}
    {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

    <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
      <h2 className="font-bold text-ink">{label("Adresse e-mail", "البريد الإلكتروني")}</h2>
      <p className="mt-1 text-xs text-slate-500">{label("La modification est immédiate, sans validation par e-mail.", "يتم التعديل فوراً دون تأكيد عبر البريد الإلكتروني.")}</p>
      <form onSubmit={saveEmail} className="mt-4 space-y-4">
        <label className="block text-sm font-semibold text-slate-700">
          {label("Nouvelle adresse e-mail", "البريد الإلكتروني الجديد")}
          <input required type="email" maxLength={254} autoComplete="email" className={inputClass} value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={emailSaving}>{emailSaving ? label("Mise à jour…", "جارٍ التحديث…") : label("Mettre à jour l’e-mail", "تحديث البريد الإلكتروني")}</Button>
        </div>
      </form>
    </section>

    <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
      <h2 className="font-bold text-ink">{label("Mot de passe", "كلمة المرور")}</h2>
      <p className="mt-1 text-xs text-slate-500">{label("Saisissez votre mot de passe actuel et choisissez-en un nouveau. Le changement est immédiat et vous serez déconnecté pour vous reconnecter.", "أدخل كلمة المرور الحالية واختر كلمة مرور جديدة. سيتم التغيير فوراً وسيتم تسجيل خروجك لتسجيل الدخول مجدداً.")}</p>
      <form onSubmit={changePassword} className="mt-4 space-y-4">
        <label className="block text-sm font-semibold text-slate-700">
          {label("Mot de passe actuel", "كلمة المرور الحالية")}
          <input required type="password" autoComplete="current-password" className={inputClass} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-slate-700">
            {label("Nouveau mot de passe", "كلمة المرور الجديدة")}
            <input required minLength={6} maxLength={128} type="password" autoComplete="new-password" className={inputClass} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
          </label>
          <label className="block text-sm font-semibold text-slate-700">
            {label("Confirmer le nouveau mot de passe", "تأكيد كلمة المرور الجديدة")}
            <input required minLength={6} maxLength={128} type="password" autoComplete="new-password" className={inputClass} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
          </label>
        </div>
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={passwordChanging}>{passwordChanging ? label("Modification…", "جارٍ التغيير…") : label("Modifier le mot de passe", "تغيير كلمة المرور")}</Button>
        </div>
      </form>
    </section>
  </div>;
}

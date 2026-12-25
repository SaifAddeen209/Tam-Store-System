import { SignInForm } from "@/components/admin/entry";
import { Logo } from "@/components/admin/bits";

export const metadata = { title: "الدخول" };

export default function Login() {
  return (
    <main className="entry">
      <Logo />
      <h1>دخول الفريق</h1>
      <SignInForm />
    </main>
  );
}

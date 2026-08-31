import { signIn } from "@/app/(auth)/actions";
import { SignInScreen } from "@/components/screens/SignInScreen";

export default function SignInPage() {
  return <SignInScreen onSignIn={signIn} />;
}

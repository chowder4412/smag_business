import { useRouter } from "expo-router";
import { SmagBusinessSplash } from "@/components/SmagBusinessSplash";
import { auth } from "@/lib/firebase";

export default function Index() {
  const router = useRouter() as { replace: (href: string) => void };

  const handleFinish = () => {
    if (auth.currentUser) {
      router.replace("/(app)/home");
    } else {
      router.replace("/(auth)/login");
    }
  };

  return <SmagBusinessSplash onFinish={handleFinish} />;
}

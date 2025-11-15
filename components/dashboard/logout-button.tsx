"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { useSupabase } from "@/components/providers";

type LogoutButtonProps = ButtonProps & {
  redirectTo?: string;
};

export const LogoutButton = ({
  redirectTo = "/login",
  children,
  ...props
}: LogoutButtonProps) => {
  const { supabase } = useSupabase();
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const handleSignOut = async () => {
    setIsSigningOut(true);
    await supabase.auth.signOut();
    setIsSigningOut(false);
    router.replace(redirectTo);
  };

  return (
    <Button onClick={handleSignOut} variant="outline" {...props}>
      <LogOut className="mr-2 size-4" />
      {isSigningOut ? "Signing out..." : children ?? "Sign out"}
    </Button>
  );
};


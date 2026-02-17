"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import Image from "next/image";
import { LoginForm } from "@/components/auth/login-form";
import { RegisterForm } from "@/components/auth/register-form";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

type AuthTab = "login" | "register";

interface AuthModalContextValue {
  openAuthModal: (tab?: AuthTab) => void;
  closeAuthModal: () => void;
}

const AuthModalContext = createContext<AuthModalContextValue | null>(null);

export function AuthModalProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<AuthTab>("login");

  const closeAuthModal = useCallback(() => setOpen(false), []);
  const openAuthModal = useCallback((nextTab: AuthTab = "login") => {
    setTab(nextTab);
    setOpen(true);
  }, []);

  const value = useMemo<AuthModalContextValue>(
    () => ({
      openAuthModal,
      closeAuthModal,
    }),
    [openAuthModal, closeAuthModal]
  );

  return (
    <AuthModalContext.Provider value={value}>
      {children}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className={`w-full max-w-[560px] rounded-[24px] border border-[#F9A03F]/45 px-5 pb-7 pt-14 shadow-[0_18px_38px_rgba(0,0,0,0.2)] sm:px-8 ${
            tab === "login"
              ? "bg-gradient-to-br from-[#fffef9] via-[#fffdf6] to-[#fff9ef]"
              : "bg-gradient-to-br from-[#fffefb] via-[#fffdf7] to-[#fffaf1]"
          }`}
        >
          <div className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2">
            <div className="flex size-24 items-center justify-center">
              <Image
                src="/auth/cozy-study.png"
                alt="CozyStudy mascot"
                width={124}
                height={124}
                className="h-22 w-22 object-contain"
                priority
              />
            </div>
          </div>

          <DialogHeader className="items-center text-center">
            <DialogTitle className="text-3xl font-semibold tracking-tight text-[#3b1f12] sm:text-4xl">
              {tab === "login" ? (
                <>
                  Welcome to{" "}
                  <span className="text-[#D45113]">Cozy</span>
                  <span className="text-[#FFF2C2]">Study</span>
                </>
              ) : (
                <>
                  Join{" "}
                  <span className="text-[#D45113]">Cozy</span>
                  <span className="text-[#FFF2C2]">Study</span>
                </>
              )}
            </DialogTitle>
            <DialogDescription className="pt-1 text-lg text-[#5a3322] sm:text-xl">
              {tab === "login"
                ? "Sign in with your email and password"
                : "Create your account and start studying"}
            </DialogDescription>
          </DialogHeader>

          {tab === "login" ? (
            <LoginForm redirectTo={null} onSuccess={closeAuthModal} />
          ) : (
            <RegisterForm redirectTo={null} onSuccess={closeAuthModal} />
          )}

          <div className="flex items-center justify-center gap-2 pt-1 text-base text-[#4c2b1f]">
            <span>{tab === "login" ? "No account yet?" : "Already have an account?"}</span>
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 text-base font-semibold text-[#D45113] hover:text-[#b7430f]"
              onClick={() => setTab((prev) => (prev === "login" ? "register" : "login"))}
            >
              {tab === "login" ? "Register" : "Sign in"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AuthModalContext.Provider>
  );
}

export function useAuthModal() {
  const context = useContext(AuthModalContext);
  if (!context) {
    throw new Error("useAuthModal must be used within AuthModalProvider");
  }
  return context;
}

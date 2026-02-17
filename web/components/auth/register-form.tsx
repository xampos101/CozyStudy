"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { register as apiRegister } from "@/lib/api";
import { demoRegister } from "@/lib/api-demo";
import { useIsDemoMode } from "@/lib/demo-context";
import { setStoredDemoSession } from "@/lib/auth-demo";

const registerSchema = z
  .object({
    email: z.email("Please enter a valid email address"),
    username: z
      .string()
      .min(3, "Username must be at least 3 characters")
      .max(50, "Username must be at most 50 characters"),
    password: z
      .string()
      .min(12, "Password must be at least 12 characters")
      .max(128, "Password must be at most 128 characters"),
    confirmPassword: z.string().min(1, "Please confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

type RegisterFormValues = z.infer<typeof registerSchema>;

interface RegisterFormProps {
  redirectTo?: string | null;
  onSuccess?: () => void;
}

export function RegisterForm({ redirectTo = "/rooms", onSuccess }: Readonly<RegisterFormProps>) {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const isDemoMode = useIsDemoMode();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      email: "",
      username: "",
      password: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(values: RegisterFormValues) {
    setSubmitError(null);
    try {
      if (isDemoMode) {
        const res = await demoRegister({
          email: values.email,
          username: values.username,
          password: values.password,
        });
        setStoredDemoSession({
          user: {
            id: res.user.id,
            email: res.user.email,
            username: res.user.username,
          },
          at: 1,
        });
        if (redirectTo) {
          router.push(redirectTo);
        }
        router.refresh();
        onSuccess?.();
        return;
      }
      await apiRegister({
        email: values.email,
        username: values.username,
        password: values.password,
      });
      if (redirectTo) {
        router.push(redirectTo);
      }
      router.refresh();
      onSuccess?.();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Registration failed. Please try again."
      );
    }
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="mx-auto grid w-full max-w-[480px] gap-4 pt-2"
    >
      {isDemoMode && (
        <p className="rounded-2xl bg-[#F9A03F]/35 px-4 py-2 text-sm text-[#4c2b1f]">
          Demo mode: any valid email/username/password will register and open
          study rooms.
        </p>
      )}
      <div className="grid gap-2">
        <Label htmlFor="email" className="text-lg font-semibold text-black">
          Email
        </Label>
        <Input
          id="email"
          type="email"
          placeholder="youremail@example.com"
          autoComplete="email"
          aria-invalid={!!errors.email}
          className="h-12 rounded-full border-[1.5px] border-[#F9A03F] bg-[#fffaf3] px-5 text-base text-black shadow-sm transition placeholder:text-[#915b3f]/70 focus-visible:ring-2 focus-visible:ring-[#F9A03F]/70"
          {...register("email")}
        />
        {errors.email && (
          <p className="text-sm text-destructive" role="alert">
            {errors.email.message}
          </p>
        )}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="username" className="text-lg font-semibold text-black">
          Username
        </Label>
        <Input
          id="username"
          type="text"
          placeholder="username"
          autoComplete="username"
          aria-invalid={!!errors.username}
          className="h-12 rounded-full border-[1.5px] border-[#F9A03F] bg-[#fffaf3] px-5 text-base text-[#3b1f12] shadow-sm transition placeholder:text-[#915b3f]/70 focus-visible:ring-2 focus-visible:ring-[#F9A03F]/70"
          {...register("username")}
        />
        {errors.username && (
          <p className="text-sm text-destructive" role="alert">
            {errors.username.message}
          </p>
        )}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="password" className="text-lg font-semibold text-black">
          Password
        </Label>
        <div className="relative">
          <Input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            aria-invalid={!!errors.password}
            className="h-12 rounded-full border-[1.5px] border-[#F9A03F] bg-[#fffaf3] px-5 pr-12 text-base text-black shadow-sm transition placeholder:text-[#915b3f]/70 focus-visible:ring-2 focus-visible:ring-[#F9A03F]/70"
            {...register("password")}
          />
          <button
            type="button"
            className="absolute right-4 top-1/2 -translate-y-1/2 text-[#D45113]/80 transition hover:text-[#b7430f]"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
          >
            <Image
              src={showPassword ? "/auth/eyes-open.png" : "/auth/eyes-closed.png"}
              alt={showPassword ? "Password visible" : "Password hidden"}
              width={22}
              height={22}
              className="h-[22px] w-[22px] object-contain"
            />
          </button>
        </div>
        {errors.password && (
          <p className="text-sm text-destructive" role="alert">
            {errors.password.message}
          </p>
        )}
      </div>
      <div className="grid gap-2">
        <Label
          htmlFor="confirmPassword"
          className="text-lg font-semibold text-black"
        >
          Confirm Password
        </Label>
        <div className="relative">
          <Input
            id="confirmPassword"
            type={showConfirmPassword ? "text" : "password"}
            autoComplete="new-password"
            aria-invalid={!!errors.confirmPassword}
            className="h-12 rounded-full border-[1.5px] border-[#F9A03F] bg-[#fffaf3] px-5 pr-12 text-base text-black shadow-sm transition placeholder:text-[#915b3f]/70 focus-visible:ring-2 focus-visible:ring-[#F9A03F]/70"
            {...register("confirmPassword")}
          />
          <button
            type="button"
            className="absolute right-4 top-1/2 -translate-y-1/2 text-[#D45113]/80 transition hover:text-[#b7430f]"
            onClick={() => setShowConfirmPassword((prev) => !prev)}
            aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
            aria-pressed={showConfirmPassword}
          >
            <Image
              src={showConfirmPassword ? "/auth/eyes-open.png" : "/auth/eyes-closed.png"}
              alt={showConfirmPassword ? "Confirm password visible" : "Confirm password hidden"}
              width={22}
              height={22}
              className="h-[22px] w-[22px] object-contain"
            />
          </button>
        </div>
        {errors.confirmPassword && (
          <p className="text-sm text-destructive" role="alert">
            {errors.confirmPassword.message}
          </p>
        )}
      </div>
      {submitError && (
        <p className="text-sm text-destructive" role="alert">
          {submitError}
        </p>
      )}
      <Button
        type="submit"
        disabled={isSubmitting}
        className="mt-1 h-12 w-full rounded-full bg-[#D45113] text-xl font-semibold text-white shadow-[0_8px_16px_rgba(0,0,0,0.18)] hover:bg-[#b7430f]"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Creating account…
          </>
        ) : (
          "Create account"
        )}
      </Button>
    </form>
  );
}

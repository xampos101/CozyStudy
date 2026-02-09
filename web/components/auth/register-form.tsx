"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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
    email: z.string().email({ message: "Please enter a valid email address" }),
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

export function RegisterForm() {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);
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
          at: Date.now(),
        });
        router.push("/rooms");
        router.refresh();
        return;
      }
      await apiRegister({
        email: values.email,
        username: values.username,
        password: values.password,
      });
      router.push("/rooms");
      router.refresh();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Registration failed. Please try again."
      );
    }
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="grid max-w-md w-full mx-auto gap-4"
    >
      {isDemoMode && (
        <p className="rounded-xl bg-tea-green/30 px-3 py-2 text-sm text-rust-brown-900">
          Demo mode: any valid email/username/password will register and open
          study rooms.
        </p>
      )}
      <div className="grid gap-2">
        <Label htmlFor="email" className="text-[#813405] font-medium font-chivo-mono">
          Email
        </Label>
        <Input
          id="email"
          type="email"
          placeholder="youremail@example.com"
          autoComplete="email"
          aria-invalid={!!errors.email}
          className="bg-white border-[#813405] focus-visible:border-[#813405]"
          {...register("email")}
        />
        {errors.email && (
          <p className="text-sm text-destructive" role="alert">
            {errors.email.message}
          </p>
        )}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="username" className="text-[#813405] font-medium font-chivo-mono">
          Username
        </Label>
        <Input
          id="username"
          type="text"
          placeholder="username"
          autoComplete="username"
          aria-invalid={!!errors.username}
          className="bg-white border-[#813405] focus-visible:border-[#813405]"
          {...register("username")}
        />
        {errors.username && (
          <p className="text-sm text-destructive" role="alert">
            {errors.username.message}
          </p>
        )}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="password" className="text-[#813405] font-medium font-chivo-mono">
          Password
        </Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!errors.password}
          className="bg-white border-[#813405] focus-visible:border-[#813405]"
          {...register("password")}
        />
        {errors.password && (
          <p className="text-sm text-destructive" role="alert">
            {errors.password.message}
          </p>
        )}
      </div>
      <div className="grid gap-2">
        <Label
          htmlFor="confirmPassword"
          className="text-[#813405] font-medium font-chivo-mono"
        >
          Confirm Password
        </Label>
        <Input
          id="confirmPassword"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!errors.confirmPassword}
          className="bg-white border-[#813405] focus-visible:border-[#813405]"
          {...register("confirmPassword")}
        />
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
        className="w-full bg-[#813405] hover:bg-rust-brown-600"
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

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
import { login } from "@/lib/api";
import { demoLogin } from "@/lib/api-demo";
import { useIsDemoMode } from "@/lib/demo-context";
import { setStoredDemoSession } from "@/lib/auth-demo";

const loginSchema = z.object({
  email: z.string().email({ message: "Please enter a valid email address" }),
  password: z.string().min(1, "Password is required"),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginForm() {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const isDemoMode = useIsDemoMode();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: LoginFormValues) {
    setSubmitError(null);
    try {
      if (isDemoMode) {
        const res = await demoLogin(values);
        setStoredDemoSession({
          user: { id: res.user.id, email: res.user.email, username: res.user.username },
          at: Date.now(),
        });
        router.push("/rooms");
        router.refresh();
        return;
      }
      await login(values);
      router.push("/rooms");
      router.refresh();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Login failed. Please try again.");
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4 max-w-md mx-auto w-full">
      {isDemoMode && (
        <p className="rounded-xl bg-tea-green/30 px-3 py-2 text-sm text-rust-brown-900">
          Demo mode: any email/password will sign you in and open the study room.
        </p>
      )}
      <div className="grid gap-2">
        <Label htmlFor="email" className="text-[#813405] font-medium font-chivo-mono">Email</Label>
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
        <Label htmlFor="password" className="text-[#813405] font-medium font-chivo-mono">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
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
      {submitError && (
        <p className="text-sm text-destructive" role="alert">
          {submitError}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting} className="w-full bg-[#813405] hover:bg-rust-brown-600">
        {isSubmitting ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Logging in…
          </>
        ) : (
          "Login"
        )}
      </Button>
    </form>
  );
}

import Link from "next/link";
import Image from "next/image";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "@/components/auth/login-form";

export default function LoginPage() {
  return (
    <div
      className="relative min-h-screen flex items-center justify-center p-4 bg-cover bg-center bg-no-repeat"
      style={{ backgroundImage: "url('/login-bg.jpg')" }}
    >
      <div className="absolute inset-0 bg-gradient-to-br from-soft-peach-50/90 to-carrot-orange-50/90" aria-hidden />
      <div className="relative z-10 w-full max-w-4xl">
      <Card className="w-full rounded-[30px] bg-[#faebd7] border-rust-brown-200/50 shadow-xl font-chivo-mono min-h-[500px] flex flex-col justify-center">
        <CardHeader className="space-y-1 text-center">
          <div className="flex justify-center mb-4">
            <div className="rounded-full bg-[#813405] p-3">
              <Image
                src="/cozystudy.png"
                alt="CozyStudy"
                width={140}
                height={140}
                className="object-contain"
                priority
              />
            </div>
          </div>
          <CardTitle className="text-2xl font-semibold text-rust-brown-900">
            Welcome to <span className="text-primary">CozyStudy</span>
          </CardTitle>
          <CardDescription className="text-rust-brown-700">
            Sign in with your email and password
          </CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm />
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Don&apos;t have an account?{" "}
            <Link href="/register" className="text-[#813405] hover:underline font-medium">
              Register
            </Link>
          </p>
        </CardContent>
      </Card>
      </div>
    </div>
  );
}

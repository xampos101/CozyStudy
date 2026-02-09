import Link from "next/link";
import Image from "next/image";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RegisterForm } from "@/components/auth/register-form";

export default function RegisterPage() {
  return (
    <div
      className="relative flex min-h-screen items-center justify-center bg-cover bg-center bg-no-repeat p-4"
      style={{ backgroundImage: "url('/login-bg.jpg')" }}
    >
      <div
        className="absolute inset-0 bg-gradient-to-br from-soft-peach-50/90 to-carrot-orange-50/90"
        aria-hidden
      />
      <div className="relative z-10 w-full max-w-4xl">
        <Card className="font-chivo-mono flex min-h-[500px] w-full flex-col justify-center rounded-[30px] border-rust-brown-200/50 bg-[#faebd7] shadow-xl">
          <CardHeader className="space-y-1 text-center">
            <div className="mb-4 flex justify-center">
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
              Create your <span className="text-primary">CozyStudy</span> account
            </CardTitle>
            <CardDescription className="text-rust-brown-700">
              Join and start studying with others
            </CardDescription>
          </CardHeader>
          <CardContent>
            <RegisterForm />
            <p className="mt-4 text-center text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link
                href="/login"
                className="font-medium text-[#813405] hover:underline"
              >
                Sign in
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

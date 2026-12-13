import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import { createMetadata, SUPPORT_EMAIL } from "@/lib/seo";
import SignInForm from "@/app/account/sign-in-form";
import Inventory from "./inventory";

export const metadata = createMetadata({
  title: "Los Angeles service leads for local businesses",
  description:
    "Request introductions to Los Angeles customers seeking mobile dog grooming or office chair cleaning. Browse availability and prices by service.",
  path: "/local-referrals",
});
export default async function LocalReferrals() {
  const signedIn = !!verifySessionValue(
    (await cookies()).get(SESSION_COOKIE)?.value,
  );
  return (
    <div className="mx-auto max-w-5xl px-6 py-14 md:py-20">
      <p className="text-sm font-bold text-blue">
        LOS ANGELES &nbsp; / &nbsp; LOCAL INTRODUCTIONS
      </p>
      <h1 className="mt-5 max-w-3xl text-4xl font-extrabold tracking-tight md:text-6xl">
        Find customers looking for your service.
      </h1>
      <p className="mt-5 max-w-2xl text-lg text-foreground/70">
        Choose a service and the number of introductions you can handle. We
        check your business and ask each customer to approve an introduction
        before you pay.
      </p>
      <Inventory signedIn={signedIn} />
      {!signedIn && (
        <section id="signin" className="mb-12 max-w-md scroll-mt-20">
          <h2 className="mb-3 text-2xl font-bold">
            Sign in with your business email
          </h2>
          <SignInForm />
        </section>
      )}
      <section className="max-w-3xl space-y-4 rounded-2xl bg-slate-50 p-6 text-sm leading-relaxed">
        <h2 className="text-xl font-bold">How an introduction works</h2>
        <p>
          One lead means one service request, regardless of the number of dogs
          or chairs. Once approved, pay the displayed pack total through Stripe.
          Return here with the same sign-in to view each customer’s email and
          request details. An introduction does not guarantee a sale.
        </p>
        <p>
          Requests expire after 48 hours if checkout hasn’t started.
          Availability can change during review. We share a request with one
          purchasing business. Contact the customer only about the requested
          work. No resale, mailing lists or unrelated marketing.
        </p>
        <p>
          We store your email, business name and order status to review your
          request, confirm permission and fulfill the order. We identify your
          business to the customer. A customer can withdraw, and contact access
          ends within 30 days of their original request. For delivery issues or
          privacy help, contact{" "}
          <a className="font-bold text-blue" href={"mailto:" + SUPPORT_EMAIL}>
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
      </section>
    </div>
  );
}

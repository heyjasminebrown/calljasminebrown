import Link from "next/link";
import { listHeldNumbers } from "@/lib/data/held-numbers";
import { HeldNumberCard } from "@/components/messages/HeldNumberCard";

export default async function UnknownNumbersPage() {
  const { numbers, error } = await listHeldNumbers();
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6">
      <Link href="/messages" className="text-sm font-medium text-[#34223a] hover:underline">
        ← Messages
      </Link>
      <h1 className="mt-2 font-serif text-2xl font-semibold text-neutral-900 sm:text-[28px]">Unknown numbers</h1>
      <p className="mt-1 text-[15px] text-neutral-500">
        Texts and calls from numbers that aren&apos;t in your CRM and have no name (not saved in Quo either). Nobody is added without a name: type
        theirs to add them, and their messages come with them.
      </p>
      {error && <p className="mt-4 text-sm font-medium text-red-600">Couldn&apos;t load them: {error}</p>}
      <div className="mt-5 space-y-3">
        {numbers.length === 0 && !error ? <p className="py-10 text-center text-sm text-neutral-400">Nothing waiting.</p> : null}
        {numbers.map((n) => (
          <HeldNumberCard key={n.phone} number={n} />
        ))}
      </div>
    </div>
  );
}

import Link from "next/link";

type Card = {
  href: string;
  title: string;
  fields: { label: string; value: string }[];
};

export function CompareCards({ cards }: { cards: Card[] }) {
  return <div className="grid gap-4 md:hidden">
    {cards.map(card => <article key={card.href} className="min-w-0 rounded-2xl border border-grey-200 bg-white p-4">
      <h2 className="mb-3 text-base font-bold">
        <Link href={card.href} className="inline-flex min-h-11 items-center text-blue-700 underline">{card.title}</Link>
      </h2>
      <dl className="divide-y divide-grey-100">
        {card.fields.map(field => <div key={field.label} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3 py-3">
          <dt className="text-sm font-semibold text-grey-700">{field.label}</dt>
          <dd className="whitespace-pre-wrap break-words text-sm leading-relaxed text-grey-900">{field.value}</dd>
        </div>)}
      </dl>
    </article>)}
  </div>;
}

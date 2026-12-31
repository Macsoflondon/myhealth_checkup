import { Fragment } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@/lib/router-compat";
import MainLayout from "@/layouts/MainLayout";
import { formatFeeAmount } from "@/lib/comparisonFormat";
import {
  bloodTestsHubQueryOptions,
  type BloodTestsHub,
  type HubGroup,
  type HubTestRow,
} from "@/services/blood-tests-hub";
import {
  ALL_IN_PRICE_SECTION,
  BLOOD_TESTS_HUB_META,
  FAQ_HEADING,
  FEE_NOTES_INTRO,
  HUB_NOTICE,
  HUB_SECTIONS,
  bloodTestFaqs,
  hubIntro,
  leftOutNote,
  parseInlineLinks,
  type HubSection,
} from "@/data/bloodTestsHubContent";

const LINK_CLASS =
  "font-medium text-brand-navy underline decoration-brand-turquoise decoration-2 underline-offset-4 hover:text-brand-pink";

// Same zone on the server and in the browser, so the hydrated date matches.
const londonDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** "23 December 2026", or "22 December 2026 to 23 December 2026". */
function checkedLabel(hub: Pick<BloodTestsHub, "checkedFrom" | "checkedTo">) {
  if (!hub.checkedFrom || !hub.checkedTo) return null;
  const from = londonDate.format(new Date(hub.checkedFrom));
  const to = londonDate.format(new Date(hub.checkedTo));
  return from === to ? from : `${from} to ${to}`;
}

function InlineText({ text }: { text: string }) {
  return (
    <>
      {parseInlineLinks(text).map((segment, index) =>
        segment.kind === "link" ? (
          <Link key={index} to={segment.to} className={LINK_CLASS}>
            {segment.text}
          </Link>
        ) : (
          <Fragment key={index}>{segment.text}</Fragment>
        ),
      )}
    </>
  );
}

function ProseSection({ section }: { section: HubSection }) {
  return (
    <section aria-labelledby={section.id} className="mt-12 max-w-3xl">
      <h2 id={section.id} className="type-card-title text-brand-navy">
        {section.heading}
      </h2>
      {section.paragraphs.map((paragraph) => (
        <p key={paragraph} className="type-body mt-4 text-slate-700">
          <InlineText text={paragraph} />
        </p>
      ))}
      {section.bullets && (
        <ul className="type-body mt-4 list-disc space-y-2 pl-6 text-slate-700">
          {section.bullets.map((bullet) => (
            <li key={bullet}>{bullet}</li>
          ))}
        </ul>
      )}
      {section.after?.map((paragraph) => (
        <p key={paragraph} className="type-body mt-4 text-slate-700">
          <InlineText text={paragraph} />
        </p>
      ))}
    </section>
  );
}

/** Mobile label for a cell; the table header carries it from md up. */
const CellLabel = ({ children }: { children: string }) => (
  <span className="font-medium text-slate-500 md:hidden">{children}: </span>
);

function PriceCell({ row }: { row: HubTestRow }) {
  return (
    <td className="col-start-2 row-start-1 text-right align-top md:table-cell md:px-4 md:py-3">
      <span className="block text-lg font-bold text-brand-navy">
        {row.isFrom && "From "}
        {formatFeeAmount(row.total)}
      </span>
      {row.priceNote && (
        <span className="mt-0.5 block text-xs leading-snug text-slate-600">
          {row.priceNote}
        </span>
      )}
    </td>
  );
}

function GroupTable({ group }: { group: HubGroup }) {
  const headingId = `table-${group.key}`;
  const leftOut = leftOutNote(group.leftOut);
  return (
    <section aria-labelledby={headingId} className="mt-12">
      <h2 id={headingId} className="type-card-title text-brand-navy">
        {group.title}
      </h2>
      <p className="mt-2 max-w-3xl text-sm text-slate-600">{group.rule}</p>
      <table className="mt-4 block w-full text-left text-sm md:table md:table-fixed md:border-collapse">
        <caption className="sr-only">
          {group.title}: each provider&apos;s cheapest all-in price, lowest
          first
        </caption>
        {/* Same column widths in every table, so the prices line up. */}
        <colgroup className="hidden md:table-column-group">
          <col className="w-[31%]" />
          <col className="w-[11%]" />
          <col className="w-[16%]" />
          <col className="w-[14%]" />
          <col className="w-[15%]" />
          <col className="w-[13%]" />
        </colgroup>
        <thead className="hidden md:table-header-group">
          <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <th scope="col" className="px-4 py-2 font-semibold">
              Provider and test
            </th>
            <th scope="col" className="px-4 py-2 font-semibold">
              Biomarkers
            </th>
            <th scope="col" className="px-4 py-2 font-semibold">
              Sample
            </th>
            <th scope="col" className="px-4 py-2 font-semibold">
              Where
            </th>
            <th scope="col" className="px-4 py-2 font-semibold">
              Results
            </th>
            <th scope="col" className="px-4 py-2 text-right font-semibold">
              All-in price
            </th>
          </tr>
        </thead>
        <tbody className="block space-y-3 md:table-row-group md:space-y-0">
          {group.rows.map((row) => (
            <tr
              key={row.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 rounded-xl border border-slate-200 p-4 md:table-row md:rounded-none md:border-0 md:border-b md:p-0"
            >
              <td className="col-start-1 row-start-1 min-w-0 align-top md:table-cell md:px-4 md:py-3">
                <span className="block font-semibold text-brand-navy">
                  {row.provider}
                </span>
                <Link
                  to={row.href}
                  className="mt-0.5 block break-words text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-brand-pink"
                >
                  {row.testName}
                </Link>
              </td>
              <td className="col-span-2 align-top text-slate-700 md:table-cell md:px-4 md:py-3">
                <CellLabel>Biomarkers</CellLabel>
                {row.countLabel ?? row.biomarkerCount ?? "Not stated"}
              </td>
              <td className="col-span-2 align-top text-slate-700 md:table-cell md:px-4 md:py-3">
                <CellLabel>Sample</CellLabel>
                {row.sample}
              </td>
              <td className="col-span-2 align-top text-slate-700 md:table-cell md:px-4 md:py-3">
                <CellLabel>Where</CellLabel>
                {row.collection}
              </td>
              <td className="col-span-2 align-top text-slate-700 md:table-cell md:px-4 md:py-3">
                <CellLabel>Results</CellLabel>
                {row.turnaround}
              </td>
              <PriceCell row={row} />
            </tr>
          ))}
        </tbody>
      </table>
      {leftOut && <p className="mt-3 text-sm text-slate-600">{leftOut}</p>}
      <p className="mt-3 text-sm text-slate-700">
        {group.links.map((link, index) => (
          <Fragment key={link.to}>
            {index > 0
              ? " or "
              : link.label.startsWith("all ")
                ? "See "
                : "See our "}
            <Link to={link.to} className={LINK_CLASS}>
              {link.label}
            </Link>
          </Fragment>
        ))}
        .
      </p>
    </section>
  );
}

const BloodTestsHubPage = () => {
  const { data: hub } = useSuspenseQuery(bloodTestsHubQueryOptions);
  const checked = checkedLabel(hub);
  const faqs = bloodTestFaqs(hub);

  return (
    <MainLayout>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 md:py-12">
        <h1 className="type-page-title text-brand-navy">
          {BLOOD_TESTS_HUB_META.heading}
        </h1>
        <p className="type-body mt-4 max-w-3xl text-slate-700">
          {hubIntro(hub)}
        </p>
        <div className="mt-6 max-w-3xl rounded-xl border border-brand-turquoise/40 bg-brand-turquoise/5 p-4 text-sm text-slate-700">
          <p className="font-semibold text-brand-navy">
            {checked
              ? `Prices checked ${checked}.`
              : "Price check date not available."}
          </p>
          <p className="mt-1">{HUB_NOTICE}</p>
        </div>

        {hub.groups.map((group) => (
          <GroupTable key={group.key} group={group} />
        ))}

        <ProseSection section={ALL_IN_PRICE_SECTION} />
        {hub.feeNotes.length > 0 && (
          <div className="max-w-3xl">
            <p className="type-body mt-4 text-slate-700">{FEE_NOTES_INTRO}</p>
            <ul className="mt-3 space-y-2 text-sm text-slate-700">
              {hub.feeNotes.map((note) => (
                <li
                  key={note.note}
                  className="rounded-lg border border-slate-200 px-4 py-3"
                >
                  <span className="font-semibold text-brand-navy">
                    {note.provider}:
                  </span>{" "}
                  {note.note}
                </li>
              ))}
            </ul>
          </div>
        )}

        {HUB_SECTIONS.map((section) => (
          <ProseSection key={section.id} section={section} />
        ))}

        <section aria-labelledby="faqs" className="mt-12 max-w-3xl">
          <h2 id="faqs" className="type-card-title text-brand-navy">
            {FAQ_HEADING}
          </h2>
          {faqs.map((faq) => (
            <div key={faq.question} className="mt-6">
              <h3 className="font-semibold text-brand-navy">{faq.question}</h3>
              <p className="type-body mt-2 text-slate-700">{faq.answer}</p>
            </div>
          ))}
        </section>
      </div>
    </MainLayout>
  );
};

export default BloodTestsHubPage;

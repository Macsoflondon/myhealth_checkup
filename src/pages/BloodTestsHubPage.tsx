import { Fragment } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@/lib/router-compat";
import { PriceTable, checkedLabel } from "@/components/compare/price-table";
import MainLayout from "@/layouts/MainLayout";
import { bloodTestsHubQueryOptions } from "@/services/blood-tests-hub";
import {
  ALL_IN_PRICE_SECTION,
  BLOOD_TESTS_HUB_META,
  FAQ_HEADING,
  FEE_NOTES_INTRO,
  HUB_NOTICE,
  HUB_SECTIONS,
  bloodTestFaqs,
  hubIntro,
  parseInlineLinks,
  type HubSection,
} from "@/data/bloodTestsHubContent";

const LINK_CLASS =
  "font-medium text-brand-navy underline decoration-brand-turquoise decoration-2 underline-offset-4 hover:text-brand-pink";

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
          <PriceTable key={group.key} group={group} />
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

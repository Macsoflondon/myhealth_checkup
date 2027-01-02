import { providerUrlRel } from "@/lib/affiliate/commission-disclosure";
import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@/lib/router-compat";
import { providerArticlesQuery } from "@/lib/blog/article-query";
import { ArticleImage } from "@/components/tests/ArticleImage";
import { selectTopicArticles } from "@/lib/blog/topic-relevance";

interface CategoryGuidesProps {
  /** Heading shown above the cards, e.g. "At Home Test Kit Guides". */
  heading: string;
  /** Topic text used to match relevant provider articles. */
  topic: string;
  limit?: number;
}

const formatDate = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/London",
  });
};

/**
 * Topic-matched provider articles, shown between a category page's benefits
 * grid and its quiz banner. Aggregator pattern: links out to the provider.
 */
const CategoryGuides: React.FC<CategoryGuidesProps> = ({
  heading,
  topic,
  limit = 3,
}) => {
  const { data: liveArticles = [] } = useQuery(providerArticlesQuery);
  const articles = useMemo(
    () => selectTopicArticles(liveArticles, topic, limit),
    [liveArticles, topic, limit],
  );

  if (articles.length === 0) return null;

  return (
    <section className="mb-12" aria-labelledby="category-guides-heading">
      <h2
        id="category-guides-heading"
        className="type-section-title text-center text-[#081129] mb-8"
      >
        {heading}
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
        {articles.map((article) => (
          <article
            key={article.url}
            className="group flex flex-col bg-white rounded-2xl border border-[#081129]/15 overflow-hidden transition-all duration-200 hover:border-[#22c0d4] hover:shadow-lg hover:-translate-y-0.5"
          >
            <ArticleImage article={article} className="h-40" />
            <div className="flex flex-col flex-1 p-5">
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-brand-turquoise-text">
                  {article.category}
                </span>
                <span className="text-xs text-[#081129]/50">
                  {article.provider}
                </span>
              </div>
              <h3 className="font-heading text-base font-bold text-[#081129] leading-snug mb-2">
                {article.title}
              </h3>
              <p className="text-sm text-[#081129]/75 leading-relaxed line-clamp-3">
                {article.excerpt}
              </p>
              <div className="mt-4 pt-3 border-t border-[#081129]/10 flex items-center justify-between">
                <span className="text-xs text-[#081129]/50">
                  {formatDate(article.date)}
                </span>
                <a
                  href={article.url}
                  target="_blank"
                  rel={providerUrlRel(
                    article.url,
                    "noopener noreferrer nofollow",
                  )}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-[#e70d69] hover:text-brand-turquoise-text transition-colors"
                >
                  Read article →
                </a>
              </div>
            </div>
          </article>
        ))}
      </div>

      <div className="text-center mt-6">
        <Link
          to="/blog"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-[#081129] underline underline-offset-4 hover:text-brand-turquoise-text transition-colors"
        >
          View all articles
        </Link>
      </div>
    </section>
  );
};

export default CategoryGuides;

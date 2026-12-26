import type { BlogLocale } from "@/lib/blog-locale";

/** A month, a year or a shelf as one line, its count beside the name, opening in place. */
function Fold({
  id,
  label,
  count,
  open,
  heading: Heading,
  className,
  children,
  ...data
}: {
  id: string;
  label: string;
  count: number;
  open?: boolean;
  heading: "h2" | "h3";
  className: string;
  children: React.ReactNode;
  "data-month"?: string;
  "data-shelf"?: string;
}) {
  return (
    // The reader's choice is restored before React sees the element again.
    <details
      id={id}
      className={`note-fold ${className}`}
      open={open}
      suppressHydrationWarning
      {...data}
    >
      <summary>
        <Heading>{label}</Heading> <span>{count}</span>
      </summary>
      {children}
    </details>
  );
}

/** Rows the newest month shows before its own toggle. */
const MONTH_ROWS = 12;

/** `unlisted` is a note of the month shown elsewhere: counted, its row hidden. */
export type Month<T> = {
  month: string;
  label: string;
  items: T[];
  extra?: number;
  unlisted?: T;
};

/**
 * Newest first. The newest year is open ground; any earlier one is a line. Only
 * the newest month is open, and shows at most MONTH_ROWS. `idPrefix` keeps ids
 * apart between the All view and a topic's.
 */
export function FoldedYears<T>({
  years,
  rows,
  locale,
  idPrefix = "",
}: {
  years: { year: string; months: Month<T>[] }[];
  rows: (items: T[]) => React.ReactNode;
  locale: BlogLocale;
  idPrefix?: string;
}) {
  return years.map(({ year, months }, y) => {
    const folds = months.map((entry, m) => {
      const { month, label, items, extra = 0, unlisted } = entry;
      const id = `${idPrefix}m-${month}`;
      const newest = y === 0 && m === 0;
      const shown = newest ? items.slice(0, MONTH_ROWS) : items;
      const more = items.slice(shown.length);
      return (
        <Fold
          key={month}
          id={id}
          data-month={month}
          label={label}
          count={items.length + extra}
          open={newest}
          heading="h3"
          className="note-month"
        >
          {rows(shown)}
          {/* For a topic's view, which may have no other row in this month. */}
          {unlisted && <div hidden>{rows([unlisted])}</div>}
          {more.length > 0 && (
            <details
              id={`${id}-more`}
              className="note-more"
              suppressHydrationWarning
            >
              <summary>
                {locale === "zh-Hans"
                  ? `另 ${more.length} 篇`
                  : `${more.length} more`}
              </summary>
              {rows(more)}
            </details>
          )}
        </Fold>
      );
    });
    return y === 0 ? (
      <section key={year} className="note-year">
        <h2>{year}</h2>
        {folds}
      </section>
    ) : (
      <Fold
        key={year}
        id={`${idPrefix}y-${year}`}
        label={year}
        count={months.reduce(
          (n, month) => n + month.items.length + (month.extra ?? 0),
          0,
        )}
        heading="h2"
        className="note-past"
      >
        {folds}
      </Fold>
    );
  });
}

export type Shelf<T> = { shelf: string; label: string; items: T[] };

/** Notes outside the timeline, one closed line per section. */
export function ShelfFolds<T>({
  shelves,
  rows,
  open,
  idPrefix = "",
}: {
  shelves: Shelf<T>[];
  rows: (items: T[]) => React.ReactNode;
  open?: boolean;
  idPrefix?: string;
}) {
  return shelves.map(({ shelf, label, items }) => (
    <Fold
      key={shelf}
      id={`${idPrefix}shelf-${shelf}`}
      data-shelf={shelf}
      label={label}
      count={items.length}
      open={open}
      heading="h2"
      className="note-shelf"
    >
      {rows(items)}
    </Fold>
  ));
}

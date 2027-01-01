/**
 * Router-compat shim — bridges @/lib/router-compat v6 call sites to
 * @tanstack/react-router without hand-rewriting every component.
 * This is the same load-bearing pattern used in Klar's dev-copy migration.
 */
import {
  useNavigate as tsNavigate,
  useLocation as tsLocation,
  useParams as tsParams,
  useRouter,
  Link as TSLink,
} from "@tanstack/react-router";
import {
  useEffect,
  useMemo,
  useCallback,
  useRef,
  forwardRef,
  type ComponentProps,
  type ReactNode,
} from "react";

// ---------- shared URL parsing ----------

function parseTo(to: string): {
  pathname: string;
  search?: Record<string, string>;
  hash?: string;
} {
  const [beforeHash, hashStr] = (to ?? "").split("#");
  const [pathname, searchStr] = beforeHash.split("?");
  return {
    // react-router keeps the current path for search-only ("?a=1") and
    // hash-only ("#section") targets; TanStack's "." means current route.
    pathname: pathname || ".",
    search: searchStr
      ? Object.fromEntries(new URLSearchParams(searchStr))
      : undefined,
    hash: hashStr || undefined,
  };
}

// ---------- useNavigate ----------

type NavigateOptions = { replace?: boolean; state?: unknown };

type NavigateFn = {
  (to: string | number, options?: NavigateOptions): void;
  (delta: number): void;
};

export function useNavigate(): NavigateFn {
  const tsNav = tsNavigate();
  const router = useRouter();
  return useCallback(
    (to: string | number, options?: NavigateOptions) => {
      if (typeof to === "number") {
        router.history.go(to);
        return;
      }
      const { pathname, search, hash } = parseTo(to);
      tsNav({
        to: pathname,
        search: search as never,
        hash,
        state: options?.state as never,
        replace: options?.replace,
      });
    },
    [tsNav, router],
  ) as NavigateFn;
}

// ---------- useLocation ----------

export function useLocation() {
  const loc = tsLocation();
  return useMemo(
    () => ({
      pathname: loc.pathname,
      // searchStr already starts with "?".
      search: loc.searchStr ?? "",
      hash: loc.hash ?? "",
      state: (loc.state ?? null) as unknown,
      key: loc.pathname + (loc.searchStr ?? ""),
    }),
    [loc.pathname, loc.searchStr, loc.hash, loc.state],
  );
}

// ---------- useParams ----------

export function useParams<
  T extends Record<string, string | undefined> = Record<
    string,
    string | undefined
  >,
>(): T {
  return tsParams({ strict: false } as never) as T;
}

// ---------- useSearchParams (@/lib/router-compat compat) ----------

/**
 * The address's parameters as plain text. The router writes a text that reads
 * as JSON in quotes (a search for "25" becomes q=%2225%22), so the values are
 * taken from what it parsed, not from the address.
 */
function toSearchParams(search: unknown): URLSearchParams {
  const params = new URLSearchParams();
  if (search && typeof search === "object")
    for (const [name, value] of Object.entries(search))
      for (const one of Array.isArray(value) ? value : [value])
        if (one !== undefined)
          params.append(
            name,
            one && typeof one === "object" ? JSON.stringify(one) : String(one),
          );
  return params;
}

export function useSearchParams(): [
  URLSearchParams,
  (
    init:
      | URLSearchParams
      | Record<string, string>
      | ((prev: URLSearchParams) => URLSearchParams),
    opts?: { replace?: boolean },
  ) => void,
] {
  const loc = tsLocation();
  const nav = tsNavigate();
  const router = useRouter();
  const params = useMemo(() => toSearchParams(loc.search), [loc.search]);
  const setParams = useCallback(
    (
      init:
        | URLSearchParams
        | Record<string, string>
        | ((prev: URLSearchParams) => URLSearchParams),
      opts?: { replace?: boolean },
    ) => {
      // Functional updaters read the router's live location, not the render
      // snapshot — react-router passes call-time params, and chained updates
      // within one tick must see each other's writes.
      const live = router.state.location;
      const current = toSearchParams(live.search);
      const next =
        typeof init === "function"
          ? init(current)
          : init instanceof URLSearchParams
            ? init
            : new URLSearchParams(init);
      const searchObj: Record<string, string> = {};
      next.forEach((v, k) => {
        searchObj[k] = v;
      });
      nav({
        to: live.pathname,
        search: searchObj as never,
        replace: opts?.replace,
      });
    },
    [nav, router],
  );
  return [params, setParams];
}

// ---------- Link ----------

type LinkProps = Omit<ComponentProps<typeof TSLink>, "to"> & {
  to: string;
  replace?: boolean;
  state?: unknown;
  children?: ReactNode;
};

export const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
  { to, replace, state, children, ...rest },
  ref,
) {
  const { pathname, search, hash } = parseTo(to);
  return (
    <TSLink
      ref={ref as never}
      to={pathname as never}
      search={search as never}
      hash={hash}
      replace={replace}
      state={state as never}
      {...((rest ?? {}) as Record<string, unknown>)}
    >
      {children}
    </TSLink>
  );
});

// ---------- Navigate ----------

/**
 * Moves on once for each address. The router's own Navigate moves again on
 * every render that gives it new props, and these props are built on each
 * render: a page that also reads the location then never settled.
 */
export function Navigate({
  to,
  replace,
  state,
}: {
  to: string;
  replace?: boolean;
  state?: unknown;
}) {
  const navigate = useNavigate();
  const options = useRef({ replace, state });
  useEffect(() => {
    navigate(to, options.current);
  }, [navigate, to]);
  return null;
}

// ---------- Outlet ----------

// ---------- NavLink (react-router-dom compat, incl. function-form props) ----------

type NavLinkRenderProps = { isActive: boolean; isPending: boolean };

type NavLinkProps = Omit<LinkProps, "className" | "style" | "children"> & {
  className?: string | ((props: NavLinkRenderProps) => string);
  style?:
    React.CSSProperties | ((props: NavLinkRenderProps) => React.CSSProperties);
  children?: ReactNode | ((props: NavLinkRenderProps) => ReactNode);
  end?: boolean;
};

export const NavLink = forwardRef<HTMLAnchorElement, NavLinkProps>(
  function NavLink({ to, className, style, children, end, ...rest }, ref) {
    const { pathname } = useLocation();
    const target = parseTo(to).pathname.replace(/\/+$/, "") || "/";
    const isActive = end
      ? pathname === target
      : pathname === target ||
        pathname.startsWith(target === "/" ? "/" : `${target}/`);
    const renderProps: NavLinkRenderProps = { isActive, isPending: false };
    return (
      <Link
        ref={ref}
        to={to}
        className={
          typeof className === "function" ? className(renderProps) : className
        }
        style={typeof style === "function" ? style(renderProps) : style}
        {...rest}
      >
        {typeof children === "function" ? children(renderProps) : children}
      </Link>
    );
  },
);

// ---------- MemoryRouter (test-only passthrough) ----------
// Unit tests wrap components in <MemoryRouter>; real routing context comes from
// the TanStack router in the app. This keeps test files type-checking until the
// test suite is re-wired to TanStack's test utilities.

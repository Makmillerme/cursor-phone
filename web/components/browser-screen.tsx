"use client";

import { ChevronLeftIcon, PlusIcon, SquareStackIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { onBrowserOpen } from "@/lib/browser-open";
import { framePath, youtubeCatalog, youtubeEmbed } from "@/lib/frame-path";
import { resolveAddress } from "@/lib/local-url";

type Visit =
  | { kind: "home" }
  | { kind: "search"; query: string }
  | { kind: "page"; url: string };

type Page = {
  id: string;
  title: string;
  draft: string;
  visits: Visit[];
  index: number;
  stamp: number;
};

type Hit = { title: string; url: string; snippet: string; source?: string };

type FeedItem = { id: string; title: string; author: string; length: string; views: string };

type FeedState = { url: string; title: string; status: "loading" | "ready" | "empty"; items: FeedItem[] };

type ResultState = {
  query: string;
  status: "loading" | "ready" | "empty";
  items: Hit[];
  source?: string | null;
};

const control =
  "size-10 shrink-0 border border-input bg-background hover:bg-muted dark:bg-background dark:hover:bg-muted";

function blankPage(id: string): Page {
  return { id, title: "Search", draft: "", visits: [{ kind: "home" }], index: 0, stamp: 0 };
}

const embedCache = new Map<string, boolean>();

const directSandbox =
  "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals allow-presentation";

function useEmbed(url: string | null) {
  const [state, setState] = useState<{ url: string | null; mode: "pending" | "direct" | "proxy" }>({
    url: null,
    mode: "pending",
  });
  useEffect(() => {
    if (!url) return;
    const known = embedCache.get(url);
    if (known !== undefined) {
      setState({ url, mode: known ? "direct" : "proxy" });
      return;
    }
    let cancel = false;
    setState({ url, mode: "pending" });
    const controller = new AbortController();
    fetch(`/api/embed?url=${encodeURIComponent(url)}`, { cache: "no-store", signal: controller.signal })
      .then((response) => response.json())
      .then((body: { embed?: boolean }) => {
        const embed = body.embed === true;
        embedCache.set(url, embed);
        if (!cancel) setState({ url, mode: embed ? "direct" : "proxy" });
      })
      .catch(() => {
        if (!cancel) setState({ url, mode: "proxy" });
      });
    return () => {
      cancel = true;
      controller.abort();
    };
  }, [url]);
  if (!url) return "pending";
  const known = embedCache.get(url);
  if (known !== undefined) return known ? "direct" : "proxy";
  if (state.url !== url) return "pending";
  return state.mode;
}

function visitTitle(visit: Visit, search = "Search", tab = "Tab") {
  if (visit.kind === "home") return search;
  if (visit.kind === "search") return visit.query.length > 28 ? `${visit.query.slice(0, 28)}…` : visit.query;
  try {
    const parsed = new URL(visit.url);
    const port = parsed.port ? `:${parsed.port}` : "";
    return `${parsed.hostname.replace(/^www\./, "")}${port}`;
  } catch {
    return tab;
  }
}

function visitDraft(visit: Visit) {
  if (visit.kind === "search") return visit.query;
  if (visit.kind === "page") return visit.url;
  return "";
}

function withVisit(page: Page, visit: Visit) {
  const kept = page.visits.slice(0, page.index + 1);
  const last = kept[kept.length - 1];
  const same =
    last?.kind === visit.kind &&
    (last.kind === "home" ||
      (last.kind === "search" && visit.kind === "search" && last.query === visit.query) ||
      (last.kind === "page" && visit.kind === "page" && last.url === visit.url));
  const visits = same ? kept : [...kept, visit];
  return {
    ...page,
    visits,
    index: visits.length - 1,
    title: visitTitle(visit),
    draft: visitDraft(visit),
  };
}

export function BrowserScreen({ onReveal }: { onReveal: () => void }) {
  const { t } = useI18n();
  const [pages, setPages] = useState<Page[]>([blankPage("home")]);
  const [active, setActive] = useState("home");
  const [tabsOpen, setTabsOpen] = useState(false);
  const [results, setResults] = useState<Record<string, ResultState>>({});
  const [feeds, setFeeds] = useState<Record<string, FeedState>>({});
  const [challengeUrl, setChallengeUrl] = useState<string | null>(null);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const pullRef = useRef({ y: 0, top: 0 });
  const reloadRef = useRef(() => {});
  const page = pages.find((item) => item.id === active) ?? pages[0];
  const visit = page?.visits[page.index];
  const video = visit?.kind === "page" ? youtubeEmbed(visit.url) : null;
  const embed = useEmbed(video ? null : visit?.kind === "page" ? visit.url : null);

  function patch(id: string, update: (page: Page) => Page) {
    setPages((current) => {
      const next = current.map((item) => (item.id === id ? update(item) : item));
      pagesRef.current = next;
      return next;
    });
  }

  function openDraft() {
    if (!page) return;
    const raw = page.draft.trim();
    if (!raw) return;
    const url = resolveAddress(raw);
    if (!url) return;
    if (url.includes("duckduckgo.com/")) {
      const query = new URL(url).searchParams.get("q") || raw;
      patch(page.id, (item) => withVisit(item, { kind: "search", query }));
      return;
    }
    patch(page.id, (item) => withVisit(item, { kind: "page", url }));
  }

  function back() {
    if (!page || page.index === 0) return;
    setChallengeUrl(null);
    patch(page.id, (item) => {
      const index = item.index - 1;
      const previous = item.visits[index];
      return { ...item, index, title: visitTitle(previous), draft: visitDraft(previous) };
    });
  }

  function reload() {
    if (!page || !visit || visit.kind === "home") return;
    patch(page.id, (item) => ({ ...item, stamp: item.stamp + 1 }));
  }

  reloadRef.current = reload;

  function add() {
    const id = crypto.randomUUID();
    const next = [...pagesRef.current, blankPage(id)];
    pagesRef.current = next;
    setPages(next);
    setActive(id);
  }

  function close(id: string) {
    setPages((current) => {
      const next = current.filter((item) => item.id !== id);
      if (next.length === 0) {
        const fresh = blankPage(crypto.randomUUID());
        pagesRef.current = [fresh];
        setActive(fresh.id);
        return [fresh];
      }
      pagesRef.current = next;
      setActive((selected) => (selected === id ? (next.at(-1)?.id ?? next[0].id) : selected));
      return next;
    });
  }

  function place(url: string) {
    setChallengeUrl(null);
    const current = pagesRef.current;
    const same = current.find((item) => item.visits.some((entry) => entry.kind === "page" && entry.url === url));
    if (same) {
      const index = same.visits.findIndex((entry) => entry.kind === "page" && entry.url === url);
      const next = current.map((item) =>
        item.id === same.id
          ? { ...item, index, title: visitTitle(item.visits[index]), draft: url }
          : item,
      );
      pagesRef.current = next;
      setPages(next);
      setActive(same.id);
      return;
    }
    const blank = current.find((item) => item.visits.length === 1 && item.visits[0].kind === "home" && !item.draft);
    const id = blank?.id ?? crypto.randomUUID();
    const nextPage = withVisit(blank ?? blankPage(id), { kind: "page", url });
    const next = blank ? current.map((item) => (item.id === id ? nextPage : item)) : [...current, nextPage];
    pagesRef.current = next;
    setPages(next);
    setActive(id);
  }

  useEffect(() => {
    return onBrowserOpen(({ url, reveal }) => {
      place(url);
      if (reveal) onReveal();
    });
  }, [onReveal]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; url?: string; query?: string };
      if (data?.type === "cursor-phone-blocked" && typeof data.url === "string" && data.url) {
        const current = pagesRef.current.find((item) => item.id === active) ?? pagesRef.current[0];
        if (!current) return;
        const next = pagesRef.current.map((item) =>
          item.id === current.id ? { ...item, draft: data.url!, title: visitTitle({ kind: "page", url: data.url! }) } : item,
        );
        pagesRef.current = next;
        setPages(next);
        setChallengeUrl(data.url);
        return;
      }
      const current = pagesRef.current.find((item) => item.id === active) ?? pagesRef.current[0];
      if (!current) return;
      const query = data?.type === "cursor-phone-search" ? data.query?.trim() : "";
      const visitNext = query
        ? ({ kind: "search", query } as const)
        : data?.type === "cursor-phone-browse" && data.url
          ? ({ kind: "page", url: data.url } as const)
          : null;
      if (!visitNext) return;
      const next = pagesRef.current.map((item) => (item.id === current.id ? withVisit(item, visitNext) : item));
      pagesRef.current = next;
      setPages(next);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [active]);

  useEffect(() => {
    if (!page || visit?.kind !== "search") return;
    const id = page.id;
    const query = visit.query;
    const stamp = page.stamp;
    let cancel = false;
    setResults((current) => ({
      ...current,
      [id]: { query, status: "loading", items: current[id]?.query === query ? current[id].items : [] },
    }));
    void fetch(`/api/search?q=${encodeURIComponent(query)}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { results?: Hit[]; source?: string | null }) => {
        if (cancel) return;
        const items = body.results ?? [];
        setResults((current) => ({
          ...current,
          [id]: {
            query,
            status: items.length > 0 ? "ready" : "empty",
            items,
            source: body.source ?? items[0]?.source ?? null,
          },
        }));
      })
      .catch(() => {
        if (!cancel) {
          setResults((current) => ({ ...current, [id]: { query, status: "empty", items: [], source: null } }));
        }
      });
    return () => {
      cancel = true;
    };
  }, [page?.id, page?.stamp, visit?.kind, visit?.kind === "search" ? visit.query : ""]);

  useEffect(() => {
    if (!page || visit?.kind !== "page") return;
    const url = visit.url;
    if (youtubeEmbed(url) || !youtubeCatalog(url)) return;
    const id = page.id;
    const stamp = page.stamp;
    let cancel = false;
    setFeeds((current) => ({
      ...current,
      [id]: {
        url,
        title: current[id]?.url === url ? current[id].title : "",
        status: "loading",
        items: current[id]?.url === url ? current[id].items : [],
      },
    }));
    const fresh = stamp > 0 ? "&fresh=1" : "";
    void fetch(`/api/youtube?url=${encodeURIComponent(url)}${fresh}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { title?: string; items?: FeedItem[] }) => {
        if (cancel) return;
        const items = (body.items ?? []).filter((item) => /^[\w-]{11}$/.test(item.id) && item.title);
        setFeeds((current) => ({
          ...current,
          [id]: { url, title: body.title ?? "", status: items.length > 0 ? "ready" : "empty", items },
        }));
      })
      .catch(() => {
        if (!cancel) setFeeds((current) => ({ ...current, [id]: { url, title: "", status: "empty", items: [] } }));
      });
    return () => {
      cancel = true;
    };
  }, [page?.id, page?.stamp, visit?.kind, visit?.kind === "page" ? visit.url : ""]);

  if (!page || !visit) return null;
  const searchLabel = t("browser.search");
  const tabLabel = t("browser.tab");
  const pageTitle = (item: Page) => visitTitle(item.visits[item.index] ?? item.visits[0], searchLabel, tabLabel);
  const found = results[page.id];
  const catalog = visit.kind === "page" && !video && youtubeCatalog(visit.url);
  const feed = feeds[page.id];
  const showChallenge = Boolean(
    challengeUrl && visit.kind === "page" && (visit.url === challengeUrl || page.draft === challengeUrl),
  );

  function rememberPull(target: HTMLElement, y: number) {
    pullRef.current = { y, top: target.scrollTop };
  }

  function releasePull(y: number) {
    if (pullRef.current.top <= 0 && y - pullRef.current.y > 72) reloadRef.current();
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
      <form
        className="flex items-center gap-1 border-b bg-background px-2 py-2"
        onSubmit={(event) => {
          event.preventDefault();
          setChallengeUrl(null);
          openDraft();
        }}
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          className={control}
          disabled={page.index === 0}
          onClick={back}
        >
          <ChevronLeftIcon />
          <span className="sr-only">{t("browser.back")}</span>
        </Button>
        <Input
          value={page.draft}
          onChange={(event) => patch(page.id, (item) => ({ ...item, draft: event.target.value }))}
          placeholder={t("browser.orAddress")}
          inputMode="search"
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="h-10 min-w-0 flex-1 rounded-lg bg-background px-3 font-mono text-base dark:bg-background"
        />
        <Sheet open={tabsOpen} onOpenChange={setTabsOpen}>
          <SheetTrigger asChild>
            <Button type="button" variant="ghost" size="icon-lg" className={control}>
              <SquareStackIcon />
              <span className="sr-only">{t("browser.tabs")}</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="bg-background pb-[max(1rem,env(safe-area-inset-bottom))]">
            <SheetHeader>
              <SheetTitle>{t("browser.tabs")}</SheetTitle>
            </SheetHeader>
            <div className="flex max-h-80 flex-col gap-1 overflow-y-auto px-4 pb-2">
              {pages.map((item) => (
                <div key={item.id} className="flex min-w-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    className={`h-11 min-w-0 flex-1 justify-start px-3 font-mono ${
                      item.id === page.id ? "bg-muted" : ""
                    }`}
                    onClick={() => {
                      setActive(item.id);
                      setTabsOpen(false);
                    }}
                  >
                    <span className="truncate">{pageTitle(item)}</span>
                  </Button>
                  <Button type="button" variant="ghost" size="icon" onClick={() => close(item.id)}>
                    <XIcon />
                    <span className="sr-only">{t("browser.closeTab", { title: pageTitle(item) })}</span>
                  </Button>
                </div>
              ))}
            </div>
          </SheetContent>
        </Sheet>
        <Button type="button" variant="ghost" size="icon-lg" className={control} onClick={add}>
          <PlusIcon />
          <span className="sr-only">{t("browser.newTab")}</span>
        </Button>
      </form>
      {showChallenge && challengeUrl ? (
        <div className="flex items-center gap-2 border-b bg-muted/40 px-3 py-2">
          <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
            {t("browser.challenge")}
          </p>
          <Button type="button" size="sm" className="shrink-0" asChild>
            <a href={challengeUrl} target="_blank" rel="noopener noreferrer">
              {t("browser.openExternal")}
            </a>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="shrink-0"
            onClick={() => {
              setChallengeUrl(null);
              reload();
            }}
          >
            {t("browser.retry")}
          </Button>
        </div>
      ) : null}
      {visit.kind === "page" ? (
        video ? (
          <iframe
            key={`${video}:${page.stamp}`}
            title={page.title}
            src={video}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture"
            className="min-h-0 w-full flex-1 border-0 bg-background"
          />
        ) : catalog ? (
          <div
            className="min-h-0 flex-1 overflow-y-auto bg-background"
            onTouchStart={(event) => rememberPull(event.currentTarget, event.touches[0]?.clientY ?? 0)}
            onTouchEnd={(event) => releasePull(event.changedTouches[0]?.clientY ?? 0)}
          >
            {!feed || feed.url !== visit.url || (feed.status === "loading" && feed.items.length === 0) ? (
              <div className="flex justify-center py-16">
                <Spinner />
              </div>
            ) : feed.status === "empty" ? (
              <p className="px-6 py-16 text-center font-mono text-sm text-muted-foreground">
                {t("browser.feedFail")}
              </p>
            ) : (
              <div className="flex flex-col gap-1 px-2 py-2">
                {feed.title ? <p className="px-3 py-2 font-mono text-xs text-muted-foreground">{feed.title}</p> : null}
                {feed.items.map((item) => {
                  const meta = [item.author, item.length, item.views].filter(Boolean).join(" · ");
                  return (
                    <Button
                      key={item.id}
                      type="button"
                      variant="ghost"
                      className="h-auto w-full min-w-0 flex-row items-start justify-start gap-3 px-2 py-2 text-left"
                      onClick={() =>
                        patch(page.id, (current) =>
                          withVisit(current, { kind: "page", url: `https://www.youtube.com/watch?v=${item.id}` }),
                        )
                      }
                    >
                      <img
                        src={`https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-16 w-28 shrink-0 rounded-md bg-muted object-cover"
                      />
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="line-clamp-2 text-sm">{item.title}</span>
                        {meta ? (
                          <span className="truncate text-xs font-normal text-muted-foreground">{meta}</span>
                        ) : null}
                      </span>
                    </Button>
                  );
                })}
              </div>
            )}
          </div>
        ) : embed === "pending" ? (
          <div className="flex min-h-0 flex-1 items-center justify-center bg-background">
            <Spinner />
          </div>
        ) : embed === "direct" ? (
          <iframe
            key={`${visit.url}:${page.stamp}`}
            title={page.title}
            src={visit.url}
            sandbox={directSandbox}
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write"
            className="min-h-0 w-full flex-1 border-0 bg-background"
          />
        ) : (
          <iframe
            key={`${visit.url}:${page.stamp}`}
            title={page.title}
            src={(() => {
              try {
                return framePath(visit.url);
              } catch {
                return "about:blank";
              }
            })()}
            className="min-h-0 w-full flex-1 border-0 bg-background"
            onLoad={(event) => {
              const doc = event.currentTarget.contentDocument;
              if (!doc) return;
              let start = 0;
              let top = 0;
              doc.addEventListener(
                "touchstart",
                (touch) => {
                  start = touch.touches[0]?.clientY ?? 0;
                  top = doc.scrollingElement?.scrollTop ?? 0;
                },
                { passive: true },
              );
              doc.addEventListener(
                "touchend",
                (touch) => {
                  const end = touch.changedTouches[0]?.clientY ?? 0;
                  if (top <= 0 && end - start > 72) reloadRef.current();
                },
                { passive: true },
              );
            }}
          />
        )
      ) : (
        <div
          className="min-h-0 flex-1 overflow-y-auto bg-background"
          onTouchStart={(event) => rememberPull(event.currentTarget, event.touches[0]?.clientY ?? 0)}
          onTouchEnd={(event) => releasePull(event.changedTouches[0]?.clientY ?? 0)}
        >
          {visit.kind === "home" ? (
            <div className="flex flex-col gap-3 px-6 py-16 text-center font-mono text-sm text-muted-foreground">
              <p>{t("browser.empty")}</p>
              <p className="text-xs">{t("browser.searchHint")}</p>
            </div>
          ) : found?.status === "loading" && found.items.length === 0 ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : found?.status === "empty" ? (
            <p className="px-6 py-16 text-center font-mono text-sm text-muted-foreground">
              {t("browser.nothing")}
            </p>
          ) : (
            <div className="flex flex-col gap-1 px-2 py-2">
              {found?.source ? (
                <p className="px-3 py-1 font-mono text-[11px] text-muted-foreground">
                  {t("browser.source", {
                    source: found.source === "google" ? "Google" : found.source === "bing" ? "Bing" : "DuckDuckGo",
                  })}
                </p>
              ) : null}
              {(found?.items ?? []).map((hit) => (
                <Button
                  key={hit.url}
                  type="button"
                  variant="ghost"
                  className="h-auto min-w-0 flex-col items-start gap-0.5 px-3 py-3 text-left"
                  onClick={() => patch(page.id, (item) => withVisit(item, { kind: "page", url: hit.url }))}
                >
                  <span className="w-full truncate font-mono text-sm">{hit.title}</span>
                  <span className="w-full truncate text-xs font-normal text-muted-foreground">{hit.url}</span>
                  {hit.snippet ? (
                    <span className="line-clamp-2 w-full text-xs font-normal text-muted-foreground">{hit.snippet}</span>
                  ) : null}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

"use client";
import type { CSSProperties, RefObject } from "react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

/** Position the menu against the search field and the available viewport. */
export function useMenuPlacement(
  anchor: RefObject<HTMLDivElement | null> | undefined,
  trigger: RefObject<HTMLElement | null>,
  desktop: boolean,
) {
  const [alignOffset, setAlignOffset] = useState(0);
  const [anchorWidth, setAnchorWidth] = useState<number>();
  const [side, setSide] = useState<"top" | "bottom">("bottom");
  useLayoutEffect(() => {
    const button = trigger.current;
    if (!button) return;
    const update = () => {
      const bounds = button.getBoundingClientRect();
      const target = anchor?.current?.getBoundingClientRect();
      setAnchorWidth(target?.width);
      const rtl = getComputedStyle(button).direction === "rtl";
      const viewport = window.visualViewport;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
      const below = viewportBottom - bounds.bottom - 23;
      const above = bounds.top - viewportTop - 23;
      const preferredHeight = 30 * parseFloat(getComputedStyle(document.documentElement).fontSize);
      // A short list can fit below the trigger while its editor cannot. Choose room
      // for the editor before Radix constrains its height to the current side.
      setSide(below < preferredHeight && above > below ? "top" : "bottom");
      // Follow the search edge in both layouts, including inset mobile triggers.
      setAlignOffset(
        desktop
          ? rtl
            ? bounds.right - (target?.right ?? bounds.right)
            : (target?.left ?? bounds.left) - bounds.left
          : rtl
            ? (target?.left ?? bounds.left) - bounds.left
            : bounds.right - (target?.right ?? bounds.right),
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(anchor?.current ?? button);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    window.visualViewport?.addEventListener("resize", update);
    window.visualViewport?.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      window.visualViewport?.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("scroll", update);
    };
  }, [anchor, desktop, trigger]);

  const anchorStyle = anchorWidth
    ? ({ "--mendy-filter-anchor-width": `${anchorWidth}px` } as CSSProperties)
    : undefined;
  return { alignOffset, side, anchorStyle };
}

/** Logical side of the desktop editor relative to the filter list. */
export type FilterEditorSide = "auto" | "end" | "start";

/**
 * Choose the anchored editor's side once per open. The list stays the positioned
 * element and the editor sits outside it, so the list never shifts beneath the pointer.
 */
export function useEditorSide({
  preference,
  detached,
  content,
  anchor,
  trigger,
  collisionPadding,
}: {
  preference: FilterEditorSide;
  detached: boolean;
  content: HTMLDivElement | null;
  anchor: RefObject<HTMLDivElement | null> | undefined;
  trigger: RefObject<HTMLElement | null>;
  collisionPadding: number;
}) {
  const [decision, setDecision] = useState<{
    preference: FilterEditorSide;
    side: "start" | "end";
    room: number;
  } | null>(null);
  useLayoutEffect(() => {
    if (!detached || !content || decision?.preference === preference) return;
    const reference = (anchor?.current ?? trigger.current)?.getBoundingClientRect();
    if (!reference) return;
    const rtl = getComputedStyle(trigger.current ?? content).direction === "rtl";
    const viewport = window.visualViewport;
    const viewportLeft = (viewport?.offsetLeft ?? 0) + collisionPadding;
    const viewportRight =
      (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth) - collisionPadding;
    // The content is exactly the list's width in this layout. Radix aligns its
    // inline-start to the anchor and shifts it only to stay inside the viewport.
    const width = content.getBoundingClientRect().width;
    const left = Math.max(
      viewportLeft,
      Math.min(rtl ? reference.right - width : reference.left, viewportRight - width),
    );
    const after = rtl ? left - viewportLeft : viewportRight - left - width;
    const before = rtl ? viewportRight - left - width : left - viewportLeft;
    const probe = document.createElement("div");
    probe.style.cssText =
      "position:absolute;visibility:hidden;height:0;width:var(--filter-editor-width)";
    content.append(probe);
    const editorWidth = probe.getBoundingClientRect().width;
    probe.remove();
    const side =
      preference !== "auto"
        ? preference
        : after >= editorWidth
          ? "end"
          : before >= editorWidth
            ? "start"
            : after >= before
              ? "end"
              : "start";
    setDecision({ preference, side, room: Math.floor(side === "end" ? after : before) });
  }, [anchor, collisionPadding, content, decision, detached, preference, trigger]);

  const side = decision?.side ?? (preference === "start" ? "start" : "end");
  const style = decision
    ? ({ "--filter-editor-room": `${Math.max(decision.room, 0)}px` } as CSSProperties)
    : undefined;
  return { side, style };
}

/** Follow the selected row while keeping the editor inside the viewport. */
export function useEditorOffset({
  detached,
  editorPanel,
  content,
  rows,
  selectedId,
  side,
}: {
  detached: boolean;
  editorPanel: RefObject<HTMLDivElement | null>;
  content: RefObject<HTMLDivElement | null>;
  rows: RefObject<Map<string, HTMLButtonElement>>;
  selectedId?: string;
  side: "start" | "end";
}) {
  const [placement, setPlacement] = useState({ offset: 0, joinTop: false, joinBottom: false });
  const measured = useRef({ id: selectedId, height: 0 });
  useLayoutEffect(() => {
    if (!detached) return;
    const panel = editorPanel.current;
    const root = content.current;
    if (!panel || !root) return;
    const update = () => {
      const row = rows.current.get(selectedId ?? "");
      if (!row) {
        setPlacement({ offset: 0, joinTop: false, joinBottom: false });
        return;
      }
      const rootTop = root.getBoundingClientRect().top;
      const list = root.querySelector('[data-slot="filter-menu-list"]');
      const listBottom = list?.getBoundingClientRect().bottom ?? rootTop;
      const currentHeight = panel.getBoundingClientRect().height;
      if (measured.current.id !== selectedId) measured.current = { id: selectedId, height: 0 };
      // Result filtering may shrink the editor. Keep its input in place instead
      // of moving it down under the pointer on every query change.
      measured.current.height = Math.max(measured.current.height, currentHeight);
      const height = measured.current.height;
      const viewport = window.visualViewport;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
      // Keep short editors inside the list's vertical span. Lower rows therefore
      // open upward even on a tall viewport, instead of dangling below the list.
      const latestTop = Math.max(rootTop, Math.min(listBottom, viewportBottom - 16) - height);
      const preferredTop = row.getBoundingClientRect().top - 5;
      // The editor does not size the floating list. A taller editor may extend
      // above it, keeping the hovered row stationary when the menu opens upward.
      const offset =
        Math.max(
          viewportTop + 16,
          Math.min(preferredTop, latestTop, viewportBottom - 16 - height),
        ) - rootTop;
      const listBounds = list?.getBoundingClientRect();
      const listStyle = list ? getComputedStyle(list) : undefined;
      const radiusLimit = listBounds ? Math.min(listBounds.width, listBounds.height) / 2 : 0;
      const topRadius = Math.min(
        parseFloat(
          (side === "end" ? listStyle?.borderStartEndRadius : listStyle?.borderStartStartRadius) ??
            "0",
        ),
        radiusLimit,
      );
      const bottomRadius = Math.min(
        parseFloat(
          (side === "end" ? listStyle?.borderEndEndRadius : listStyle?.borderEndStartRadius) ?? "0",
        ),
        radiusLimit,
      );
      const straightTop = (listBounds?.top ?? rootTop) + topRadius;
      const straightBottom = listBottom - bottomRadius;
      // The editor's corners facing the list are square only against the straight
      // part of the list's facing edge. Use actual height here: search can
      // shrink the editor while its anchored offset deliberately stays put.
      const top = rootTop + offset;
      const bottom = top + currentHeight;
      const joinTop = top >= straightTop && top < straightBottom;
      const joinBottom = bottom > straightTop && bottom <= straightBottom;
      setPlacement((previous) =>
        previous.offset === offset &&
        previous.joinTop === joinTop &&
        previous.joinBottom === joinBottom
          ? previous
          : { offset, joinTop, joinBottom },
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(panel);
    observer.observe(root);
    const list = root.querySelector('[data-slot="filter-menu-list"]');
    if (list) observer.observe(list);
    root.addEventListener("scroll", update, true);
    return () => {
      observer.disconnect();
      root.removeEventListener("scroll", update, true);
    };
  }, [detached, selectedId, editorPanel, content, rows, side]);

  return placement;
}

/** Only the visible panels receive pointer events; the positioner's empty area does not. */
export function useAnchoredPointerEvents(
  content: RefObject<HTMLDivElement | null>,
  detached: boolean,
) {
  const restore = useRef<(() => void) | undefined>(undefined);
  return useCallback(
    (node: HTMLDivElement | null) => {
      restore.current?.();
      restore.current = undefined;
      content.current = node;
      if (!detached) return;
      const positioner = node?.parentElement;
      if (!positioner?.hasAttribute("data-radix-popper-content-wrapper")) return;
      const previous = positioner.style.pointerEvents;
      positioner.style.pointerEvents = "none";
      restore.current = () => {
        positioner.style.pointerEvents = previous;
      };
    },
    [content, detached],
  );
}

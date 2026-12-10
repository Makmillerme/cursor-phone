"use client"

import * as React from "react"
import { cn } from "cn"
import { Dialog as SheetPrimitive } from "radix-ui"

import { useI18n } from "@/components/i18n-provider"
import { buttonVariants } from "@/components/ui/button"
import { XIcon } from "lucide-react"

function Sheet({ ...props }: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  const [container, setContainer] = React.useState<HTMLElement | undefined>(() => {
    if (typeof document === "undefined") return undefined
    const shell = document.querySelector("[data-shell]")
    return shell instanceof HTMLElement ? shell : undefined
  })
  React.useLayoutEffect(() => {
    const shell = document.querySelector("[data-shell]")
    const next = shell instanceof HTMLElement ? shell : undefined
    setContainer((current) => (current === next ? current : next))
  }, [])
  return (
    <SheetPrimitive.Portal data-slot="sheet-portal" container={container} {...props} />
  )
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/70 duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

type DragState = {
  startX: number
  startY: number
  lastX: number
  lastY: number
  active: boolean
  axis: "x" | "y" | null
  pointerId: number
  scrollParent: HTMLElement | null
  fromChrome: boolean
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  "data-composer-sheet": composerSheetAttr,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "top" | "right" | "bottom" | "left"
  showCloseButton?: boolean
  "data-composer-sheet"?: string | ""
}) {
  const keepComposerFocus = composerSheetAttr !== undefined
  const { t } = useI18n()
  const closeRef = React.useRef<HTMLButtonElement>(null)
  const contentRef = React.useRef<HTMLDivElement | null>(null)
  const dragRef = React.useRef<DragState | null>(null)
  const dismissingRef = React.useRef(false)
  const dismissTimer = React.useRef<number | null>(null)

  function clearDismissTimer() {
    if (dismissTimer.current != null) {
      window.clearTimeout(dismissTimer.current)
      dismissTimer.current = null
    }
  }

  function resetDragStyles() {
    const node = contentRef.current
    if (!node) return
    node.style.transform = ""
    node.style.transition = ""
    delete node.dataset.dragDismiss
    dismissingRef.current = false
    dragRef.current = null
  }

  function setOffset(x: number, y: number, animate: boolean) {
    const node = contentRef.current
    if (!node) return
    if (!x && !y) {
      node.style.transform = ""
      node.style.transition = ""
      return
    }
    node.style.transform = `translate(${x}px, ${y}px)`
    node.style.transition = animate ? "transform 180ms ease-out" : "none"
  }

  function offscreenDelta() {
    const node = contentRef.current
    const rect = node?.getBoundingClientRect()
    const w = rect?.width ?? 320
    const h = rect?.height ?? 480
    if (side === "bottom") return { x: 0, y: h + 48 }
    if (side === "top") return { x: 0, y: -(h + 48) }
    if (side === "left") return { x: -(w + 48), y: 0 }
    return { x: w + 48, y: 0 }
  }

  function endDrag(dismiss: boolean) {
    dragRef.current = null
    const node = contentRef.current
    if (!dismiss) {
      dismissingRef.current = false
      setOffset(0, 0, true)
      return
    }
    clearDismissTimer()
    dismissingRef.current = true
    if (node) node.dataset.dragDismiss = "1"
    const off = offscreenDelta()
    setOffset(off.x, off.y, true)
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      clearDismissTimer()
      node?.removeEventListener("transitionend", onEnd)
      closeRef.current?.click()
      // Always unlock — closed Radix content may stay mounted with dismissingRef stuck.
      window.setTimeout(() => {
        resetDragStyles()
      }, 280)
    }
    const onEnd = (event: TransitionEvent) => {
      if (event.propertyName && event.propertyName !== "transform") return
      finish()
    }
    node?.addEventListener("transitionend", onEnd)
    dismissTimer.current = window.setTimeout(finish, 240)
  }

  function nearestScrollParent(from: EventTarget | null) {
    const root = contentRef.current
    if (!root || !(from instanceof Element)) return root
    let cur: Element | null = from
    while (cur && cur !== root) {
      if (cur instanceof HTMLElement) {
        const style = window.getComputedStyle(cur)
        const oy = style.overflowY
        if (
          (oy === "auto" || oy === "scroll" || oy === "overlay") &&
          cur.scrollHeight > cur.clientHeight + 1
        ) {
          return cur
        }
      }
      cur = cur.parentElement
    }
    return root
  }

  function scrollBlocked(scrollParent: HTMLElement | null, deltaY: number) {
    if (!scrollParent) return false
    if (side === "bottom" && deltaY > 0 && scrollParent.scrollTop > 1) return true
    if (
      side === "top" &&
      deltaY < 0 &&
      scrollParent.scrollTop + scrollParent.clientHeight < scrollParent.scrollHeight - 1
    ) {
      return true
    }
    return false
  }

  function isTextField(target: EventTarget | null) {
    if (!(target instanceof Element)) return false
    return Boolean(target.closest("input, textarea, select, option, [contenteditable=true]"))
  }

  function inChromeZone(clientX: number, clientY: number, target: EventTarget | null) {
    if (
      target instanceof Element &&
      target.closest('[data-slot="sheet-drag-handle"], [data-slot="sheet-header"]')
    ) {
      return true
    }
    const node = contentRef.current
    if (!node) return false
    const rect = node.getBoundingClientRect()
    if (side === "bottom") return clientY - rect.top <= 72
    if (side === "top") return rect.bottom - clientY <= 72
    if (side === "left") return clientX - rect.left <= 28
    return rect.right - clientX <= 28
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    if (dismissingRef.current) {
      // Stale lock after a previous dismiss — clear if we are open again.
      if (contentRef.current?.getAttribute("data-state") === "open") {
        resetDragStyles()
      } else {
        return
      }
    }
    if (isTextField(event.target)) return
    // Close button should stay a normal tap.
    if (
      event.target instanceof Element &&
      event.target.closest('[data-slot="sheet-close"]')
    ) {
      return
    }
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      active: false,
      axis: null,
      pointerId: event.pointerId,
      scrollParent: nearestScrollParent(event.target),
      fromChrome: inChromeZone(event.clientX, event.clientY, event.target),
    }
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    drag.lastX = event.clientX
    drag.lastY = event.clientY
    const rawX = event.clientX - drag.startX
    const rawY = event.clientY - drag.startY

    if (!drag.active) {
      const absX = Math.abs(rawX)
      const absY = Math.abs(rawY)
      if (absX < 8 && absY < 8) return

      const vertical = side === "bottom" || side === "top"
      if (vertical) {
        if (absY < absX) {
          dragRef.current = null
          return
        }
        if (side === "bottom" && rawY <= 0) {
          dragRef.current = null
          return
        }
        if (side === "top" && rawY >= 0) {
          dragRef.current = null
          return
        }
        if (!drag.fromChrome && scrollBlocked(drag.scrollParent, rawY)) {
          dragRef.current = null
          return
        }
        drag.axis = "y"
      } else {
        if (absX < absY) {
          dragRef.current = null
          return
        }
        if (side === "left" && rawX >= 0) {
          dragRef.current = null
          return
        }
        if (side === "right" && rawX <= 0) {
          dragRef.current = null
          return
        }
        drag.axis = "x"
      }

      drag.active = true
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        /* ignore */
      }
    }

    if (!drag.active) return
    event.preventDefault()
    if (drag.axis === "y") {
      const y = side === "bottom" ? Math.max(0, rawY) : Math.min(0, rawY)
      setOffset(0, y, false)
    } else {
      const x = side === "left" ? Math.min(0, rawX) : Math.max(0, rawX)
      setOffset(x, 0, false)
    }
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    if (!drag.active) {
      dragRef.current = null
      return
    }
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      /* ignore */
    }
    const rawX = drag.lastX - drag.startX
    const rawY = drag.lastY - drag.startY
    const threshold = drag.fromChrome ? 56 : 72
    let shouldDismiss = false
    if (side === "bottom") shouldDismiss = rawY > threshold
    else if (side === "top") shouldDismiss = rawY < -threshold
    else if (side === "left") shouldDismiss = rawX < -threshold
    else shouldDismiss = rawX > threshold
    endDrag(shouldDismiss)
  }

  function onPointerCancel(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      /* ignore */
    }
    endDrag(false)
  }

  // Every time the sheet opens, clear leftover dismiss lock / transform.
  React.useEffect(() => {
    const node = contentRef.current
    if (!node) return
    const sync = () => {
      const state = node.getAttribute("data-state")
      if (state === "open") {
        clearDismissTimer()
        resetDragStyles()
      } else if (state === "closed") {
        // Ensure next open is not blocked by a leftover dismiss lock.
        dismissingRef.current = false
        delete node.dataset.dragDismiss
      }
    }
    sync()
    const obs = new MutationObserver(sync)
    obs.observe(node, { attributes: true, attributeFilter: ["data-state"] })
    return () => {
      obs.disconnect()
      clearDismissTimer()
    }
  }, [])

  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Content
        ref={contentRef}
        data-slot="sheet-content"
        data-side={side}
        {...(keepComposerFocus ? { "data-composer-sheet": composerSheetAttr || "" } : {})}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        className={cn(
          "fixed z-50 flex flex-col gap-4 overflow-hidden bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg outline-none touch-pan-y data-[side=left]:touch-pan-y data-[side=right]:touch-pan-y data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:max-h-[85dvh] data-[side=bottom]:overflow-y-auto data-[side=bottom]:rounded-t-2xl data-[side=bottom]:border-t data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-[86%] data-[side=left]:rounded-r-2xl data-[side=left]:sm:max-w-sm data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-[86%] data-[side=right]:rounded-l-2xl data-[side=right]:sm:max-w-sm data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:max-h-[85dvh] data-[side=top]:overflow-y-auto data-[side=top]:rounded-b-2xl data-[side=top]:border-b data-open:animate-in data-open:fade-in-0 data-[side=bottom]:data-open:slide-in-from-bottom-10 data-[side=left]:data-open:slide-in-from-left-10 data-[side=right]:data-open:slide-in-from-right-10 data-[side=top]:data-open:slide-in-from-top-10 data-closed:animate-out data-closed:fade-out-0 data-[side=bottom]:data-closed:slide-out-to-bottom-10 data-[side=left]:data-closed:slide-out-to-left-10 data-[side=right]:data-closed:slide-out-to-right-10 data-[side=top]:data-closed:slide-out-to-top-10 data-[drag-dismiss=1]:data-closed:animate-none data-[drag-dismiss=1]:data-closed:opacity-0 data-[drag-dismiss=1]:data-closed:duration-0",
          className,
        )}
        {...props}
      >
        {side === "bottom" || side === "top" ? (
          <div
            data-slot="sheet-drag-handle"
            className="flex shrink-0 cursor-grab touch-none items-center justify-center py-3 active:cursor-grabbing"
          >
            <span className="h-1 w-10 rounded-full bg-muted-foreground/35" />
            <span className="sr-only">{t("ui.close")}</span>
          </div>
        ) : null}
        {children}
        <SheetPrimitive.Close
          ref={closeRef}
          type="button"
          data-slot="sheet-close"
          tabIndex={keepComposerFocus ? -1 : undefined}
          onPointerDown={keepComposerFocus ? (event) => event.preventDefault() : undefined}
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-sm" }),
            showCloseButton ? "absolute top-3 right-3" : "sr-only",
          )}
        >
          <XIcon />
          <span className="sr-only">{t("ui.close")}</span>
        </SheetPrimitive.Close>
      </SheetPrimitive.Content>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-0.5 p-4", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn(
        "font-heading text-base font-medium text-foreground",
        className
      )}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
